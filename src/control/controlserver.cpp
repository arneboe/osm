/**
 *  OSM
 *  Copyright (C) 2026  Open Sound Meter contributors

 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.

 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.

 *  You should have received a copy of the GNU General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
#include "control/controlserver.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <mutex>

#include <QBuffer>
#include <QCoreApplication>
#include <QFile>
#include <QHostAddress>
#include <QImage>
#include <QJsonDocument>
#include <QPointer>
#include <QQuickWindow>
#include <QRandomGenerator>
#include <QSaveFile>
#include <QTcpSocket>
#include <QTime>
#include <QUrl>

#include "audio/client.h"
#include "chart/variablechart.h"
#include "common/settings.h"
#include "common/workingfolder.h"
#include "control/approval.h"
#include "control/levellog.h"
#include "control/limits.h"
#include "dsp/controller.h"
#include "dsp/state.h"
#include "generator/generator.h"
#include "source/measurement.h"
#include "sourcelist.h"

namespace control {

ControlServer::ControlServer(Settings *settings, std::shared_ptr<SourceList> sourceList, QObject *parent) :
    QObject(parent),
    m_settings(settings), m_sourceList(sourceList), m_levelLog(new LevelLog(this)), m_access(sourceList)
{
    connect(&m_server, &QTcpServer::newConnection, this, &ControlServer::onNewConnection);
}

ControlServer::~ControlServer()
{
    if (m_server.isListening()) {
        removeEndpointFile();
    }
}

void ControlServer::removeEndpointFile() const
{
    // a second OSM may have written its own file in the meantime
    QFile file(workingfolder::controlFilePath());
    if (file.open(QIODevice::ReadOnly)) {
        auto endpoint = QJsonDocument::fromJson(file.readAll()).object();
        file.close();
        if (endpoint["token"].toString() == m_token) {
            file.remove();
        }
    }
}

void ControlServer::addTarget(const QString &name, QObject *object)
{
    m_targets[name] = object;
}

void ControlServer::setNoise(Noise *noise)
{
    m_noise = noise;
    connect(noise, &Noise::changed, this, &ControlServer::noiseChanged);
    connect(noise, &Noise::ended, this, [this](const QString &reason) {
        log(tr("Noise off: %1").arg(reason));
        if (auto measurement = m_recorded ? qobject_cast<Measurement *>(m_recorded.get()) : nullptr) {
            measurement->finishRecording();
        }
    });
}

void ControlServer::setDsp(dsp::Controller *dsp)
{
    m_dsp = dsp;
}

void ControlServer::setApproval(Approval *approval)
{
    m_approval = approval;
}

QString ControlServer::noiseText() const
{
    return m_noise ? m_noise->text() : QString();
}

void ControlServer::setWindow(QObject *window)
{
    m_window = window;
}

void ControlServer::start()
{
    if (isEnabled()) {
        listen();
    }
    emit stateChanged();
}

bool ControlServer::isEnabled() const
{
    return m_settings->value("enabled", true).toBool();
}

void ControlServer::setEnabled(bool enabled)
{
    if (enabled == isEnabled()) {
        return;
    }
    m_settings->setValue("enabled", enabled);
    if (enabled) {
        listen();
    } else {
        close();
    }
    emit stateChanged();
}

bool ControlServer::isConnected() const
{
    return m_authorized.values().contains(true);
}

QString ControlServer::statusText() const
{
    if (!isEnabled()) {
        return tr("Off");
    }
    if (!m_error.isEmpty()) {
        return m_error;
    }
    return isConnected() ? tr("Claude is connected") : tr("Waiting for Claude");
}

bool ControlServer::listen()
{
    std::array<quint32, 8> random;
    QRandomGenerator::system()->fillRange(random.data(), random.size());
    m_token = QByteArray(reinterpret_cast<const char *>(random.data()), sizeof(random)).toHex();
    m_error.clear();

    if (!m_server.listen(QHostAddress::LocalHost)) {
        m_error = m_server.errorString();
    } else if (!writeEndpointFile()) {
        m_error = tr("Could not write %1").arg(workingfolder::controlFilePath());
        m_server.close();
    }
    if (!m_error.isEmpty()) {
        qWarning() << "control server:" << m_error;
    }
    return m_error.isEmpty();
}

void ControlServer::close()
{
    removeEndpointFile();
    m_server.close();
    for (auto socket : m_authorized.keys()) {
        socket->abort();
    }
}

QVariantList ControlServer::activity() const
{
    return m_activity;
}

void ControlServer::clearActivity()
{
    m_activity.clear();
    emit activityChanged();
}

void ControlServer::log(const QString &text, bool refused)
{
    m_activity.prepend(QVariantMap {
        {"time", QTime::currentTime().toString("HH:mm:ss")},
        {"text", text},
        {"refused", refused}
    });
    while (m_activity.size() > MAX_ACTIVITY) {
        m_activity.removeLast();
    }
    emit activityChanged();
}

void ControlServer::stopNoise()
{
    if (m_noise->isRunning()) {
        m_noise->stopNow("STOP pressed by the user");
    } else {
        m_noise->stopNow({});
        log(tr("STOP pressed, generator off"));
    }
}

QString ControlServer::displayName(const QJsonValue &value) const
{
    // the name of a trace says more than its id
    auto text  = value.toString();
    auto start = text.indexOf('{');
    if (value.isString() && start >= 0) {
        if (auto source = m_access.findSource(QUuid::fromString(text.mid(start)))) {
            return source->name();
        }
    }
    if (value.isString()) {
        return text;
    }
    auto json = QJsonDocument(QJsonArray {value}).toJson(QJsonDocument::Compact);
    return QString::fromUtf8(json.mid(1, json.size() - 2));
}

QString ControlServer::describeCall(const QString &method, const QJsonObject &params) const
{
    QStringList parts;
    if (method == "set") {
        auto values = params["values"].toObject();
        for (auto it = values.begin(); it != values.end(); ++it) {
            parts.append(it.key() + " = " + displayName(it.value()));
        }
        return displayName(params["target"]) + ": " + parts.join(", ");
    }
    if (method == "noise_start") {
        for (auto it = params.begin(); it != params.end(); ++it) {
            parts.append(it.key() + " = " + displayName(it.value()));
        }
        return tr("Noise on: ") + parts.join(", ");
    }
    if (method == "noise_stop") {
        return tr("Stop noise");
    }
    if (method == "record_start") {
        return tr("Record mic and reference for %1 s").arg(params["seconds"].toDouble());
    }
    if (method == "level_start") {
        return tr("Start the log of the sound level");
    }
    if (method == "level_stop") {
        return tr("Stop the log of the sound level");
    }
    if (method.startsWith("dsp_")) {
        auto values = params["changes"].toObject(params["values"].toObject());
        for (auto it = values.begin(); it != values.end(); ++it) {
            parts.append(it.key() + " = " + displayName(it.value()));
        }
        for (auto it = params.begin(); it != params.end(); ++it) {
            if (it.key() != "changes" && it.key() != "values" && it.key() != "reason") {
                parts.append(it.key() + " " + displayName(it.value()));
            }
        }
        auto reason = params["reason"].toString();
        return "DSP " + method.mid(4) + ": " + parts.join(", ") + (reason.isEmpty() ? QString() : " (" + reason + ")");
    }
    for (const auto &argument : params["arguments"].toArray()) {
        parts.append(displayName(argument));
    }
    return displayName(params["target"]) + ": " + params["method"].toString() + "(" + parts.join(", ") + ")";
}

bool ControlServer::writeEndpointFile() const
{
    if (workingfolder::controlFilePath().isEmpty()) {
        return false;
    }
    QSaveFile file(workingfolder::controlFilePath());
    if (!file.open(QIODevice::WriteOnly)) {
        return false;
    }
    QJsonObject endpoint {
        {"port", m_server.serverPort()},
        {"token", m_token},
        {"pid", static_cast<double>(QCoreApplication::applicationPid())}
    };
    file.write(QJsonDocument(endpoint).toJson());
    return file.commit();
}

void ControlServer::onNewConnection()
{
    while (auto socket = m_server.nextPendingConnection()) {
        m_authorized[socket] = false;
        connect(socket, &QTcpSocket::readyRead, this, [this, socket]() {
            onReadyRead(socket);
        });
        connect(socket, &QTcpSocket::disconnected, this, [this, socket]() {
            m_authorized.remove(socket);
            m_approval->withdraw(socket);
            if (m_recorder == socket) {
                deleteRecording();
            }
            socket->deleteLater();
            if (m_noise->isRunning() && !isConnected()) {
                m_noise->stop("connection to the bridge lost");
            }
            emit stateChanged();
        });
    }
}

void ControlServer::onReadyRead(QTcpSocket *socket)
{
    while (m_authorized.contains(socket) && socket->canReadLine()) {
        auto request = QJsonDocument::fromJson(socket->readLine()).object();
        execute(request["method"].toString(), request["params"].toObject(), request["id"], socket);
    }
    if (m_authorized.contains(socket) && socket->bytesAvailable() > MAX_REQUEST_SIZE) {
        socket->abort();
    }
}

bool ControlServer::isChange(const QString &method) const
{
    static const QStringList READING {"dsp_state", "dsp_describe", "dsp_history", "dsp_curve", "dsp_read_preset"};
    return method == "set" || method == "invoke" || method.startsWith("noise_") || method == "record_start"
           || method == "level_start" || method == "level_stop" || (method.startsWith("dsp_") && !READING.contains(method));
}

void ControlServer::execute(const QString &method, QJsonObject params, const QJsonValue &id, QTcpSocket *socket, const QStringList &approved)
{
    if (method.startsWith("dsp_") && m_authorized.value(socket)) {
        requestDsp(method, params, id, socket, approved);
        return;
    }
    // before the call, because it may delete the trace
    auto changes = m_authorized.value(socket) && isChange(method);
    auto text    = changes ? describeCall(method, params) : QString();
    try {
        auto result = handle(method, params, socket, approved);
        reply(socket, id, result);
        if (method == "set") {
            // OSM may have rounded or limited the values
            params["values"] = result;
            text = describeCall(method, params);
        }
        if (changes) {
            log(approved.isEmpty() ? text : tr("%1 (allowed by the user)").arg(text));
        }
    } catch (const NeedsApproval &question) {
        askUser(method, params, id, socket, question.actions());
    } catch (const std::exception &error) {
        auto message = QString::fromUtf8(error.what());
        reply(socket, id, {}, message);
        if (changes) {
            log(tr("Refused: %1 (%2)").arg(text, message), true);
        }
    }
}

void ControlServer::requestDsp(const QString &method, const QJsonObject &params, const QJsonValue &id, QTcpSocket *socket,
                               const QStringList &approved)
{
    m_noise->heartbeat();
    auto text = isChange(method) ? describeCall(method, params) : QString();
    m_dsp->request(method, params, approved, [this, method, params, id, text, approved, socket = QPointer<QTcpSocket>(socket)]
    (const QJsonObject & result, const QString & error) {
        if (!error.isEmpty() && result.contains("approval")) {
            if (socket && m_authorized.contains(socket)) {
                QStringList actions;
                for (const auto &action : result["approval"].toArray()) {
                    actions.append(action.toString());
                }
                askUser(method, params, id, socket, actions);
            }
            return;
        }
        if (!text.isEmpty()) {
            auto done = approved.isEmpty() ? text : tr("%1 (allowed by the user)").arg(text);
            log(error.isEmpty() ? done : tr("Refused: %1 (%2)").arg(text, error), !error.isEmpty());
        }
        if (socket) {
            reply(socket, id, result, error);
        }
    });
}

void ControlServer::askUser(const QString &method, const QJsonObject &params, const QJsonValue &id, QTcpSocket *socket,
                            const QStringList &actions)
{
    // otherwise the bridge gives up after a few seconds
    socket->write(QJsonDocument(QJsonObject {{"id", id}, {"waiting", true}}).toJson(QJsonDocument::Compact) + '\n');
    // a question is withdrawn when its connection ends, so the socket exists as long as there can be an answer
    m_approval->ask(socket, actions, params["reason"].toString(), [ = ](Approval::Answer answer) {
        if (answer == Approval::Answer::Allowed) {
            execute(method, params, id, socket, actions);
            return;
        }
        auto message = answer == Approval::Answer::Refused ? QString("the user has not allowed this, nothing was changed")
                       : QString("the user has not answered the question in OSM, nothing was changed");
        log(tr("Refused: %1 (%2)").arg(actions.join("; "), message), true);
        reply(socket, id, {}, message + ": " + actions.join("; "));
    });
}

void ControlServer::reply(QTcpSocket *socket, const QJsonValue &id, const QJsonValue &result, const QString &error)
{
    if (!m_authorized.contains(socket)) {
        return;
    }
    QJsonObject response {{"id", id}};
    if (error.isEmpty()) {
        response["result"] = result;
    } else {
        response["error"] = error;
    }
    socket->write(QJsonDocument(response).toJson(QJsonDocument::Compact) + '\n');
}

QJsonValue ControlServer::handle(const QString &method, const QJsonObject &params, QTcpSocket *socket, const QStringList &approved)
{
    if (method == "hello") {
        if (params["token"].toString() != m_token) {
            throw Error("wrong token");
        }
        m_authorized[socket] = true;
        emit stateChanged();
        return QJsonObject {{"application", "Open Sound Meter"}, {"version", APP_GIT_VERSION}};
    }
    if (!m_authorized.value(socket)) {
        throw Error("say hello first");
    }

    m_noise->heartbeat();

    if (method == "ping") {
        return m_noise->status();
    }
    if (method == "noise_start") {
        return m_noise->start(params, approved);
    }
    if (method == "noise_stop") {
        m_noise->stop("stopped by Claude");
        return m_noise->status();
    }
    if (method == "test_answer" && qEnvironmentVariableIsSet("OSM_DATA_FOLDER") && qEnvironmentVariable("OSM_DSP") != "mini") {
        // plays the user in the tests. Not possible in a normal OSM or with a real DSP
        auto question = m_approval->question();
        if (params.contains("allow")) {
            m_approval->answer(question["id"].toInt(), params["allow"].toBool());
        }
        return QJsonObject::fromVariantMap(question);
    }
    if (method == "status") {
        return status();
    }
    if (method == "devices") {
        return devices();
    }
    if (method == "data") {
        return data(params);
    }
    if (method == "image") {
        return image(params);
    }
    if (method == "record_start") {
        return startRecording(params, socket);
    }
    if (method == "record_state") {
        return recordingState();
    }
    if (method == "record_data") {
        return recordingData(params);
    }
    if (method == "record_delete") {
        deleteRecording();
        return {};
    }
    if (method == "level_start") {
        auto source = m_access.findSource(QUuid::fromString(params["source"].toString()));
        auto measurement = source ? qobject_cast<Measurement *>(source.get()) : nullptr;
        if (!measurement || !measurement->active()) {
            throw Error("source has to be a measurement which is switched on");
        }
        return m_levelLog->start(measurement);
    }
    if (method == "level_stop") {
        m_levelLog->stop("stopped by Claude");
        return m_levelLog->status();
    }
    if (method == "level_status") {
        return m_levelLog->status();
    }

    auto name = params["target"].toString();
    if (method == "describe") {
        return m_access.describe(target(name).object);
    }
    if (method == "get") {
        return m_access.get(target(name).object, params["names"].toArray());
    }
    if (method == "set") {
        auto values = params["values"].toObject();
        if (name == "generator") {
            // level and on/off only with fade-in, time limit and the limits of the project
            if (values.contains("enabled") || values.contains("gain")) {
                throw Error("use noise_start and noise_stop for level and on/off");
            }
            if (m_noise->isRunning() || m_access.get(target(name).object, {"enabled"})["enabled"].toBool()) {
                throw Error("the generator is running, stop it before changing its settings");
            }
        }
        if (name == "limits") {
            requireLimits(values, approved);
        }
        auto written = m_access.set(target(name).object, values);
        if (auto generator = qobject_cast<Generator *>(target(name).object)) {
            generator->waitForSetters();
            return m_access.get(generator, QJsonArray::fromStringList(written.keys()));
        }
        return written;
    }
    if (method == "invoke") {
        auto invoked = params["method"].toString();
        if (name == "limits") {
            NeedsApproval::require({tr("Limits for noise: call %1").arg(invoked)}, approved);
        }
        if (name == "list" && (invoked == "load" || invoked == "reset")) {
            // a project brings its own limits for noise and of the speakers
            requireProject(invoked, params["arguments"].toArray(), approved);
        }
        return m_access.invoke(target(name).object, invoked, params["arguments"].toArray());
    }
    throw Error("unknown method: " + method);
}

QString ControlServer::limitText(const QString &key, const QJsonValue &from, const QJsonValue &to) const
{
    static const QHash<QString, QString> NAMES {
        {"ceiling", tr("highest level, dBFS")}, {"startLevel", tr("level at the start, dBFS")}, {"fadeRate", tr("fade-in, dB/s")},
        {"maxLevel", tr("highest level at the microphone, dB(A)")}, {"maxDuration", tr("longest noise, s")},
        {"allowedTypes", tr("allowed signals")}
    };
    return tr("Limit for noise, %1: %2 → %3").arg(NAMES.value(key, key), displayName(from), displayName(to));
}

void ControlServer::requireLimits(const QJsonObject &values, const QStringList &approved) const
{
    auto limits = target("limits").object;
    m_access.check(limits, values);
    auto old = m_access.get(limits, QJsonArray::fromStringList(values.keys()));
    QStringList actions;
    for (auto it = values.begin(); it != values.end(); ++it) {
        if (old.value(it.key()) != it.value()) {
            actions.append(limitText(it.key(), old.value(it.key()), it.value()));
        }
    }
    NeedsApproval::require(actions, approved);
}

void ControlServer::requireProject(const QString &invoked, const QJsonArray &arguments, const QStringList &approved) const
{
    // the section "claudeControl" which the project will have afterwards: reset empties it,
    // load takes it from a project file. Other files do not touch it, a file which cannot be read is not loaded
    QJsonObject next;
    QString     action = tr("New project");
    if (invoked == "load") {
        auto url = QUrl::fromUserInput(arguments.at(0).toString());
        QFile file(url.toLocalFile());
        if (!file.open(QIODevice::ReadOnly)) {
            return;
        }
        auto document = QJsonDocument::fromJson(file.readAll());
        if (document["type"].toString() != "sourcelsist") {
            return;
        }
        next   = document["claudeControl"].toObject();
        action = tr("Load project %1").arg(url.fileName());
    }

    QStringList actions;
    if (auto limits = qobject_cast<Limits *>(m_targets.value("limits"))) {
        const auto old = limits->values(), now = Limits::valuesFrom(next["limits"].toObject());
        for (auto it = now.begin(); it != now.end(); ++it) {
            if (old.value(it.key()) != it.value()) {
                actions.append(action + ". " + limitText(it.key(), old.value(it.key()), it.value()));
            }
        }
    }

    // the same rule as dsp_speaker: entering a frequency where none was known is free, every other change asks
    const auto oldSpeakers = m_sourceList->controlData("speakers"), newSpeakers = next["speakers"].toObject();
    auto outputs = oldSpeakers.keys() + newSpeakers.keys();
    outputs.removeDuplicates();
    std::sort(outputs.begin(), outputs.end(), [](const QString & a, const QString & b) {
        return a.toInt() < b.toInt();
    });
    for (const auto &output : outputs) {
        for (auto key : {"highPassMin", "lowPassMax"}) {
            auto old = oldSpeakers[output].toObject().value(key), now = newSpeakers[output].toObject().value(key);
            if (old == now || (old.isUndefined() && now.isDouble())) {
                continue;
            }
            auto text = [](const QJsonValue & value) {
                return value.isUndefined() ? ControlServer::tr("unknown") : dsp::state::text(value);
            };
            actions.append(tr("%1. Out %2, limit of the speaker for the %3: %4 → %5").arg(action, output,
                           QString(key) == "highPassMin" ? tr("high pass") : tr("low pass"), text(old), text(now)));
        }
    }
    NeedsApproval::require(actions, approved);
}

ControlServer::Target ControlServer::target(const QString &name) const
{
    if (auto object = m_targets.value(name)) {
        return {object, {}};
    }

    auto type = name.section(':', 0, 0);
    auto key  = name.section(':', 1);

    if (type == "list") {
        if (key.isEmpty()) {
            return {m_sourceList.get(), {}};
        }
        auto source = m_access.findSource(QUuid::fromString(key));
        if (auto list = ObjectAccess::subList(source)) {
            return {list, source};
        }
        throw Error("no group or equalizer with this id: " + key);
    }
    if (type == "source") {
        if (auto source = m_access.findSource(QUuid::fromString(key))) {
            return {source.get(), source};
        }
        throw Error("no source with this id: " + key);
    }
    if ((type == "settings" || type == "dspWindow") && m_window) {
        if (auto window = m_window->property(type == "settings" ? "settingsWindow" : "dspWindow").value<QObject *>()) {
            return {window, {}};
        }
    }
    if (type == "charts" && m_window) {
        if (auto charts = m_window->property("charts").value<QObject *>()) {
            return {charts, {}};
        }
    }
    if (type == "chart" || type == "plot") {
        auto object = chart(key.toInt());
        if (type == "plot") {
            object = static_cast<Chart::VariableChart *>(object)->plot();
        }
        if (object) {
            return {object, {}};
        }
    }
    throw Error("unknown target: " + name);
}

QObject *ControlServer::chart(int number) const
{
    auto charts = m_window ? m_window->property("charts").value<QObject *>() : nullptr;
    auto view   = charts ? charts->findChild<QObject *>(QString("chart%1").arg(number)) : nullptr;
    auto chart  = view ? view->findChild<Chart::VariableChart *>() : nullptr;
    if (!chart) {
        throw Error(QString("no chart with number %1").arg(number));
    }
    return chart;
}

QJsonArray ControlServer::sources(SourceList *list) const
{
    QJsonArray result;
    for (const auto &source : list->items()) {
        if (!source) {
            continue;
        }
        QJsonObject item {
            {"uuid", source.uuid().toString()},
            {"type", source->objectName()},
            {"name", source->name()},
            {"active", source->active()},
            {"color", source->color().name(QColor::HexArgb)}
        };
        auto missing = source->property("missingDevice").toString();
        if (!missing.isEmpty()) {
            item["missingDevice"] = missing;
        }
        if (auto sub = ObjectAccess::subList(source)) {
            item["sources"] = sources(sub);
        }
        result.append(item);
    }
    return result;
}

QJsonObject ControlServer::status() const
{
    QJsonObject result {
        {"version", APP_GIT_VERSION},
        {"file", m_sourceList->currentFile().toString()},
        {"sources", sources(m_sourceList.get())}
    };
    if (auto generator = m_targets.value("generator")) {
        result["generator"] = m_access.get(generator, {"enabled", "type", "gain", "channels", "deviceId", "missingDevice"});
    }
    result["noise"] = m_noise->status();
    if (auto limits = m_targets.value("limits")) {
        result["limits"] = m_access.get(limits, {"ceiling", "startLevel", "fadeRate", "maxLevel", "maxDuration", "allowedTypes"});
    }
    QJsonArray charts;
    auto count = target("charts").object->property("count").toInt();
    for (int i = 1; i <= count; ++i) {
        charts.append(chart(i)->property("type").toString());
    }
    result["charts"] = charts;
    return result;
}

QJsonArray ControlServer::devices() const
{
    auto client = audio::Client::getInstance();
    auto input  = client->defaultDeviceId(audio::Plugin::Direction::Input);
    auto output = client->defaultDeviceId(audio::Plugin::Direction::Output);

    QJsonArray result;
    for (const auto &device : client->getDeviceList()) {
        result.append(QJsonObject {
            {"id", device.id()},
            {"name", device.name()},
            {"driver", device.pluginName()},
            {"sampleRate", static_cast<int>(device.defaultSampleRate())},
            {"inputs", QJsonArray::fromStringList(device.inputChannels())},
            {"outputs", QJsonArray::fromStringList(device.outputChannels())},
            {"default", device.id() == input || device.id() == output}
        });
    }
    return result;
}

QJsonObject ControlServer::data(const QJsonObject &params) const
{
    auto source = m_access.findSource(QUuid::fromString(params["source"].toString()));
    if (!source) {
        throw Error("no source with this id: " + params["source"].toString());
    }
    bool impulse = params["domain"].toString() == "impulse";
    auto from    = params["from"].toDouble(-INFINITY);
    auto to      = params["to"].toDouble(INFINITY);

    QMap<QString, QByteArray> columns;
    auto add = [&columns](const char *name, float value) {
        columns[name].append(reinterpret_cast<const char *>(&value), sizeof(value));
    };
    int total = 0;
    {
        // the measurement writes its data in another thread
        std::lock_guard<Abstract::Source> guard(*source);
        total = static_cast<int>(impulse ? source->timeDomainSize() : source->frequencyDomainSize());
        for (int i = 0; i < total; ++i) {
            auto x = impulse ? source->impulseTime(i) : source->frequency(i);
            if (x < from || x > to) {
                continue;
            }
            if (impulse) {
                add("time",  x);
                add("value", source->impulseValue(i));
            } else {
                add("frequency", x);
                add("magnitude", source->magnitude(i));
                add("phase",     source->phase(i).arg() * 180.f / static_cast<float>(M_PI));
                add("coherence", source->coherence(i));
                add("spectrum",  20.f * std::log10(source->module(i)));
            }
        }
    }

    QJsonObject encoded;
    for (auto it = columns.begin(); it != columns.end(); ++it) {
        encoded[it.key()] = QString::fromLatin1(it.value().toBase64());
    }
    return {{"name", source->name()}, {"type", source->objectName()}, {"total", total}, {"columns", encoded}};
}

QJsonObject ControlServer::startRecording(const QJsonObject &params, QTcpSocket *socket)
{
    // the mic also hears people, so it is only recorded during a measurement and never written to a file by OSM
    if (!m_noise->isRunning()) {
        throw Error("a recording is only possible while noise is running");
    }
    auto seconds = params["seconds"].toDouble();
    if (!(seconds > 0 && seconds <= MAX_RECORDING)) {
        throw Error(QString("seconds has to be between 0 and %1").arg(MAX_RECORDING));
    }
    auto source = m_access.findSource(QUuid::fromString(params["source"].toString()));
    auto measurement = source ? qobject_cast<Measurement *>(source.get()) : nullptr;
    if (!measurement || !measurement->active()) {
        throw Error("source has to be a measurement which is switched on");
    }
    deleteRecording();
    measurement->record(static_cast<size_t>(seconds * measurement->sampleRate()));
    m_recorded = source;
    m_recorder = socket;
    return recordingState();
}

QJsonObject ControlServer::recordingState() const
{
    auto measurement = m_recorded ? qobject_cast<Measurement *>(m_recorded.get()) : nullptr;
    if (!measurement) {
        throw Error("there is no recording");
    }
    QJsonArray calibration;
    std::lock_guard<Abstract::Source> guard(*measurement);
    if (measurement->calibration()) {
        for (const auto &row : measurement->calibrationList()) {
            calibration.append(QJsonArray {row[0], row[1], row[2]});
        }
    }
    const auto &recording = measurement->recording();
    return {
        {"sampleRate", static_cast<int>(measurement->sampleRate())},
        {"samples", static_cast<double>(recording.mic.size())},
        {"wanted", static_cast<double>(recording.wanted)},
        {"calibration", calibration}
    };
}

QJsonObject ControlServer::recordingData(const QJsonObject &params) const
{
    auto measurement = m_recorded ? qobject_cast<Measurement *>(m_recorded.get()) : nullptr;
    if (!measurement) {
        throw Error("there is no recording");
    }
    std::lock_guard<Abstract::Source> guard(*measurement);
    const auto &recording = measurement->recording();
    auto size  = static_cast<double>(recording.mic.size());
    auto from  = static_cast<int>(std::clamp(params["from"].toDouble(), 0., size));
    auto count = static_cast<int>(std::clamp(params["count"].toDouble(), 0., std::min(size - from, 1. * MAX_CHUNK)));
    auto encode = [from, count](const std::vector<float> &values) {
        return QString::fromLatin1(QByteArray::fromRawData(reinterpret_cast<const char *>(values.data() + from),
                                                           count * static_cast<int>(sizeof(float))).toBase64());
    };
    return {{"mic", encode(recording.mic)}, {"reference", encode(recording.reference)}};
}

void ControlServer::deleteRecording()
{
    if (auto measurement = m_recorded ? qobject_cast<Measurement *>(m_recorded.get()) : nullptr) {
        measurement->record(0);
    }
    m_recorded = {};
    m_recorder = nullptr;
}

QJsonObject ControlServer::image(const QJsonObject &params) const
{
    auto name   = params["window"].toString("main");
    auto main   = name == "main";
    auto object = main ? m_window : m_window->property(name == "dsp" ? "dspWindow" : name == "approval" ? "approvalWindow" : "settingsWindow").value<QObject *>();
    auto window = qobject_cast<QQuickWindow *>(object);
    if (!window || !window->isExposed()) {
        throw Error("this window is not visible, for example because it is closed or minimized");
    }
    auto picture = window->grabWindow();
    if (picture.isNull()) {
        throw Error("could not take the image");
    }
    if (main && params.contains("chart")) {
        auto item  = static_cast<Chart::VariableChart *>(chart(params["chart"].toInt()));
        auto scale = picture.width() / static_cast<qreal>(window->width());
        auto rect  = item->mapRectToScene(QRectF(0, 0, item->width(), item->height()));
        if (!item->isVisible() || rect.isEmpty()) {
            throw Error("this chart is not shown");
        }
        picture = picture.copy(QRectF(rect.topLeft() * scale, rect.size() * scale).toRect());
    }

    QByteArray data;
    QBuffer buffer(&data);
    buffer.open(QIODevice::WriteOnly);
    picture.save(&buffer, "PNG");
    return {{"width", picture.width()}, {"height", picture.height()}, {"png", QString::fromLatin1(data.toBase64())}};
}

} // namespace control
