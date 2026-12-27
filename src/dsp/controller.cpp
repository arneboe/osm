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
#include "dsp/controller.h"

#include <algorithm>
#include <cmath>
#include <mutex>

#include <QDesktopServices>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QSaveFile>
#include <QSet>
#include <QUrl>

#include "common/settings.h"
#include "common/workingfolder.h"
#include "control/approval.h"
#include "control/noise.h"
#include "dsp/mini4x4.h"
#include "dsp/response.h"
#include "dsp/simulated.h"
#include "dsp/speakers.h"
#include "source/measurement.h"
#include "source/stored.h"
#include "sourcelist.h"

namespace dsp {

static std::shared_ptr<Device> createDevice(const QString &type)
{
    if (type == "mini") {
        return std::make_shared<Mini4x4>(hidTransport(Mini4x4::VENDOR, Mini4x4::PRODUCT));
    }
    if (type == "simulated") {
        return std::make_shared<Simulated>();
    }
    if (type == "mini-test") {
        return std::make_shared<Mini4x4>(fakeMini4x4());
    }
    return nullptr;
}

//! for tests, so that they never reach a real DSP
static QString forcedType()
{
    static const auto type = qEnvironmentVariable("OSM_DSP", qEnvironmentVariableIsSet("OSM_DATA_FOLDER") ? "off" : "");
    return type;
}

Controller::Controller(Settings *settings, std::shared_ptr<SourceList> sourceList, Speakers *speakers, control::Noise *noise,
                       QObject *parent) :
    QObject(parent),
    m_settings(settings), m_sourceList(std::move(sourceList)), m_speakers(speakers), m_noise(noise), m_worker(new QObject())
{
    m_worker->moveToThread(&m_thread);
    connect(&m_thread, &QThread::finished, m_worker, &QObject::deleteLater);
    m_timer.setInterval(TICK);
    connect(&m_timer, &QTimer::timeout, this, &Controller::tick);
}

Controller::~Controller()
{
    m_thread.quit();
    m_thread.wait();
}

void Controller::start()
{
    m_thread.start();
    changeDevice(deviceType(), {});
}

/// Connection

QString Controller::deviceType() const
{
    return forcedType().isEmpty() ? m_settings->value("device", "mini").toString() : forcedType();
}

void Controller::setDeviceType(const QString &type)
{
    if (type == deviceType()) {
        return;
    }
    changeDevice(type, forUser());
}

QVariantList Controller::deviceTypes() const
{
    return {
        QVariantMap {{"id", "mini"},      {"name", "the t.racks DSP 4x4 Mini"}},
        QVariantMap {{"id", "simulated"}, {"name", tr("Simulated DSP, for trying out")}},
        QVariantMap {{"id", "off"},       {"name", tr("None")}}
    };
}

QString Controller::statusText() const
{
    return m_connected ? tr("Connected: %1").arg(m_description.value("name").toString()) : m_status;
}

void Controller::changeDevice(const QString &type, const Reply &reply)
{
    enqueue(reply, [this, type](const Reply & end) {
        if (!forcedType().isEmpty() && type != forcedType()) {
            throw Error("the device is fixed by OSM_DSP");
        }
        if (type != "mini" && type != "simulated" && type != "off" && type != forcedType()) {
            throw Error("unknown device: " + type);
        }
        if (m_device) {
            run([](Device & device) {
                device.close();
                return QJsonObject();
            }, {});
        }
        if (forcedType().isEmpty()) {
            m_settings->setValue("device", type);
        }
        m_connected = false;
        m_polling   = false;
        m_state     = {};
        m_edits     = {};
        m_history.clear();
        m_proposal  = {};
        m_presets.clear();
        m_activePreset = 0;
        m_status    = type == "off" ? tr("No DSP selected") : tr("Connecting ...");
        m_device    = createDevice(type);
        m_description = m_device ? m_device->description() : QJsonObject();
        m_retryClock.invalidate();
        if (m_device) {
            m_timer.start();
        } else {
            m_timer.stop();
        }
        emit connectionChanged();
        emit stateChanged();
        emit presetsChanged();
        emit historyChanged();
        emit proposalChanged();
        end({{"device", type}}, {});
    });
}

void Controller::run(std::function<QJsonObject(Device &)> job, const Reply &done)
{
    auto device = m_device;
    QMetaObject::invokeMethod(m_worker, [this, device, job = std::move(job), done]() {
        QJsonObject result;
        QString error;
        try {
            result = job(*device);
        } catch (const std::exception &e) {
            error = QString::fromUtf8(e.what());
        }
        QMetaObject::invokeMethod(this, [this, device, result, error, done]() {
            if (done && device == m_device) {
                done(result, error);
            }
        });
    });
}

void Controller::tick()
{
    if (m_polling) {
        return;
    }
    if (!m_connected) {
        if (!m_retryClock.isValid() || m_retryClock.elapsed() > RETRY) {
            connectDevice();
        }
        return;
    }
    if (m_refreshClock.elapsed() > REFRESH && !m_busy && m_queue.isEmpty()) {
        refresh();
        return;
    }
    m_polling = true;
    auto levels = std::make_shared<Levels>();
    run([levels](Device & device) {
        *levels = device.levels();
        return QJsonObject();
    }, [this, levels](const QJsonObject &, const QString & error) {
        m_polling = false;
        if (!error.isEmpty()) {
            if (++m_failures >= 3) {
                connectionLost(error);
            }
            return;
        }
        m_failures = 0;
        QVariantList inputs, outputs, limiting;
        for (auto value : levels->inputs) {
            inputs.append(value);
        }
        for (auto value : levels->outputs) {
            outputs.append(value);
        }
        for (auto value : levels->limiting) {
            limiting.append(value);
        }
        m_levels = {{"inputs", inputs}, {"outputs", outputs}, {"limiting", limiting}, {"clip", levels->clip}};
        emit levelsChanged();
    });
}

static QJsonObject readState(Device &device, QJsonObject result = {})
{
    result["state"] = device.read();
    result["raw"]   = QString::fromLatin1(device.raw().toHex());
    return result;
}

static QJsonObject readPresets(Device &device)
{
    return {{"presets", QJsonArray::fromStringList(device.presets())}, {"activePreset", device.activePreset()}};
}

void Controller::connectDevice()
{
    m_retryClock.start();
    m_polling = true;
    run([](Device & device) {
        device.close();
        device.open();
        return readState(device, readPresets(device));
    }, [this](const QJsonObject & result, const QString & error) {
        m_polling = false;
        if (!error.isEmpty()) {
            if (m_status != error) {
                m_status = error;
                emit connectionChanged();
            }
            return;
        }
        m_failures  = 0;
        m_connected = true;
        m_refreshClock.start();
        accept(result, Who::Device, tr("Changed while OSM was not connected"));
        setPresets(result);
        m_known.clear();

        // a copy of what was in the DSP before anything is changed
        auto files = backups();
        QFile newest(backupFolder() + "/" + files.value(0));
        auto known = !files.isEmpty() && newest.open(QIODevice::ReadOnly)
                     && QJsonDocument::fromJson(newest.readAll()).object().value("state").toObject() == m_state;
        if (!known) {
            try {
                writeBackup("start", m_state, m_raw);
                emit presetsChanged();
            } catch (const std::exception &e) {
                forUser()({}, QString::fromUtf8(e.what()));
            }
        }
        emit connectionChanged();
    });
}

void Controller::connectionLost(const QString &error)
{
    m_connected = false;
    m_failures  = 0;
    m_status    = error;
    m_levels.clear();
    m_retryClock.start();
    emit levelsChanged();
    emit connectionChanged();
}

void Controller::refresh()
{
    enqueue({}, [this](const Reply & end) {
        run([](Device & device) {
            return readState(device, {{"activePreset", device.activePreset()}});
        }, [this, end](const QJsonObject & result, const QString & error) {
            m_refreshClock.start();
            if (error.isEmpty()) {
                accept(result, Who::Device, tr("Changed at the DSP"));
                if (m_activePreset != result["activePreset"].toInt()) {
                    m_activePreset = result["activePreset"].toInt();
                    emit presetsChanged();
                }
            }
            end({}, error);
        });
    });
}

/// Operations

//! an exception becomes the answer of the operation
static void attempt(const Controller::Reply &end, const std::function<void()> &action)
{
    try {
        action();
    } catch (const control::NeedsApproval &question) {
        end({{"approval", QJsonArray::fromStringList(question.actions())}}, QString::fromUtf8(question.what()));
    } catch (const std::exception &error) {
        end({}, QString::fromUtf8(error.what()));
    }
}

void Controller::enqueue(const Reply &reply, std::function<void(const Reply &)> operation)
{
    m_queue.enqueue([this, reply, operation = std::move(operation)]() {
        Reply end = [this, reply](const QJsonObject & result, const QString & error) {
            m_busy = false;
            if (reply) {
                reply(result, error);
            }
            next();
        };
        attempt(end, [&]() {
            operation(end);
        });
    });
    next();
}

void Controller::next()
{
    if (!m_busy && !m_queue.isEmpty()) {
        m_busy = true;
        m_queue.dequeue()();
    }
}

void Controller::quiet(std::function<void(bool)> then)
{
    if (!m_noise->isRunning()) {
        then(false);
        return;
    }
    m_noise->stop("the DSP is changed");
    auto timer = new QTimer(this);
    connect(timer, &QTimer::timeout, this, [this, timer, then = std::move(then)]() {
        if (!m_noise->isRunning()) {
            timer->stop();
            timer->deleteLater();
            then(true);
        }
    });
    timer->start(20);
}

Controller::Reply Controller::forUser()
{
    return [this](const QJsonObject &, const QString & error) {
        if (m_error != error) {
            m_error = error;
            emit errorChanged();
        }
    };
}

void Controller::clearError()
{
    forUser()({}, {});
}

void Controller::requireConnection() const
{
    if (!m_connected) {
        throw Error("no connection to the DSP: " + m_status);
    }
}

void Controller::requirePreset(int number) const
{
    if (number < 1 || number > m_presets.size()) {
        throw Error(QString("there is no preset %1").arg(number));
    }
}

void Controller::change(Who who, const QString &reason, const Prepare &prepare, const Reply &reply, const QStringList &approved)
{
    enqueue(reply, [this, who, reason, prepare, approved](const Reply & end) {
        requireConnection();
        auto wanted  = prepare(m_state);
        auto rounded = m_device->rounded(wanted);
        // only what was really changed. The rest must stay exactly as it is, even if it looks odd
        auto target  = m_state;
        for (const auto &change : state::diff(m_state, wanted)) {
            state::set(target, change.path, state::get(rounded, change.path));
        }
        auto changes = state::diff(m_state, target);
        check(who, changes, target, approved);
        if (changes.isEmpty()) {
            end({{"changes", QJsonArray()}, {"note", "nothing to change, the DSP already has these values"}}, {});
            return;
        }

        // the check above has made sure that the user has allowed it. The driver refuses a limiter which is not in the list
        auto limiterAllowed = std::any_of(changes.begin(), changes.end(), [](const state::Change & change) {
            return change.path.contains(".limiter.");
        });
        auto hint  = who == Who::Claude ? unknownLimits(changes) : QString();
        auto write = [this, who, reason, target, limiterAllowed, hint, end](bool noiseStopped) {
            run([from = m_state, target, limiterAllowed](Device & device) {
                QJsonObject result;
                try {
                    device.write(from, target, limiterAllowed);
                } catch (const std::exception &error) {
                    result["error"] = QString::fromUtf8(error.what());
                }
                return readState(device, result);
            }, [this, who, reason, target, noiseStopped, hint, end](const QJsonObject & result, const QString & error) {
                if (!error.isEmpty()) {
                    end({}, error + ". It is not known which of the changes have arrived");
                    return;
                }
                QJsonObject answer;
                answer["changes"] = accept(result, who, reason);
                answer["id"]      = m_lastId;
                if (noiseStopped) {
                    answer["noise"] = "was stopped before the change, start it again if you need it";
                }
                if (!hint.isEmpty()) {
                    answer["note"] = hint;
                }
                auto missing = state::diff(target, m_state);
                if (!missing.isEmpty()) {
                    answer["different"] = toJson(missing);
                    answer["warning"]   = "the DSP reports other values than requested, see different (from: requested, to: reported)";
                }
                auto failed = result["error"].toString();
                if (!failed.isEmpty()) {
                    failed += QString(". %1 values were changed before that").arg(answer["changes"].toArray().size());
                }
                end(answer, failed);
            });
        };
        auto risky = std::any_of(changes.begin(), changes.end(), [](const state::Change & change) {
            static const QRegularExpression JUMPS("\\.(highPass|lowPass|delay|invert|sources)");
            return JUMPS.match(change.path).hasMatch();
        });
        if (who == Who::Claude && risky) {
            quiet(write);
        } else {
            write(false);
        }
    });
}

void Controller::recall(Who who, int number, const QString &reason, const Reply &reply, const QStringList &approved)
{
    enqueue(reply, [this, who, number, reason, approved](const Reply & end) {
        requireConnection();
        auto recallNow = [this, who, number, reason, end](bool noiseStopped) {
            run([number](Device & device) {
                device.recallPreset(number);
                return readState(device, {{"activePreset", device.activePreset()}});
            }, [this, who, number, reason, noiseStopped, end](const QJsonObject & result, const QString & error) {
                if (!error.isEmpty()) {
                    end({}, error);
                    return;
                }
                auto text = tr("Preset %1 recalled").arg(number);
                QJsonObject answer;
                answer["changes"] = accept(result, who, reason.isEmpty() ? text : text + ": " + reason);
                answer["id"]      = m_lastId;
                if (noiseStopped) {
                    answer["noise"] = "was stopped before the change, start it again if you need it";
                }
                m_activePreset = result["activePreset"].toInt();
                m_known[number] = m_state;
                emit presetsChanged();
                end(answer, {});
            });
        };
        if (number != 0) {
            requirePreset(number);
            if (m_presets[number - 1].isEmpty()) {
                throw Error(QString("preset %1 is empty").arg(number));
            }
        }
        if (who != Who::Claude) {
            recallNow(false);
            return;
        }
        auto check = [this, who, number, approved, recallNow, end](const QJsonObject & content, const QString & error) {
            attempt(end, [&]() {
                if (error.isEmpty()) {
                    this->check(who, state::diff(m_state, content), content, approved);
                } else {
                    auto name = number == 0 ? tr("the factory preset") : tr("preset %1 \"%2\"").arg(number).arg(m_presets[number - 1]);
                    control::NeedsApproval::require({tr("Recall %1. OSM does not know its content: limiter, crossover and levels may change")
                                                     .arg(name)}, approved);
                }
                quiet(recallNow);
            });
        };
        if (number == 0 && !m_known.contains(0)) {
            check({}, "unknown");
        } else {
            content(number, check);
        }
    });
}

void Controller::store(Who who, int number, const QString &name, const Reply &reply, const QStringList &approved)
{
    enqueue(reply, [this, who, number, name = name.trimmed(), approved](const Reply & end) {
        requireConnection();
        requirePreset(number);
        auto length = m_description.value("presetName").toInt();
        if (name.isEmpty() || name.size() > length) {
            throw Error(QString("the preset needs a name with at most %1 characters").arg(length));
        }
        auto old   = m_presets[number - 1];
        auto known = m_known.contains(number) || m_description.value("canReadPresets").toBool();
        if (who == Who::Claude && !old.isEmpty() && number != resultPreset()) {
            auto action = tr("Overwrite preset %1 \"%2\" with the current settings").arg(number).arg(old);
            control::NeedsApproval::require({known ? action : action + tr(". Its old content is lost, OSM cannot read it")}, approved);
        }
        auto storeNow = [this, number, name, end](const QString & saved) {
            run([number, name](Device & device) {
                device.storePreset(number, name);
                return readState(device, readPresets(device));
            }, [this, number, name, saved, end](const QJsonObject & result, const QString & error) {
                if (!error.isEmpty()) {
                    end({}, error);
                    return;
                }
                accept(result, Who::Device, tr("Changed by storing the preset"));
                m_known[number] = m_state;
                setPresets(result);
                QJsonObject answer {{"preset", number}, {"name", name}};
                if (!saved.isEmpty()) {
                    answer["oldContentSavedAs"] = saved;
                }
                end(answer, {});
            });
        };
        if (old.isEmpty() || !known) {
            storeNow({});
            return;
        }
        content(number, [this, number, old, storeNow, end](const QJsonObject & content, const QString & error) {
            QString saved;
            try {
                if (!error.isEmpty()) {
                    throw Error(error);
                }
                saved = writeBackup(QString("preset %1 %2").arg(number).arg(old), content);
            } catch (const std::exception &e) {
                end({}, QString::fromUtf8(e.what()));
                return;
            }
            storeNow(saved);
        });
    });
}

void Controller::content(int number, const Reply &done)
{
    if (m_known.contains(number)) {
        done(m_known[number], {});
    } else if (m_description.value("canReadPresets").toBool()) {
        run([number](Device & device) {
            return device.readPreset(number);
        }, done);
    } else {
        done({}, QString("the DSP cannot show the content of preset %1 without recalling it").arg(number));
    }
}

QJsonArray Controller::accept(const QJsonObject &data, Who who, const QString &reason)
{
    auto state   = data["state"].toObject();
    m_raw        = data["raw"].toString();
    auto changes = state::diff(m_state, state);
    auto before  = m_state;
    m_state      = state;
    if (changes.isEmpty() || before.isEmpty()) {
        if (before.isEmpty()) {
            emit stateChanged();
        }
        return {};
    }

    // dragging a point in the curve is one change, not a hundred: same value, or same band, crossover or limiter
    auto places = [](const QVector<state::Change> & list) {
        QSet<QString> result;
        for (const auto &change : list) {
            result.insert(change.path.count('.') > 1 ? change.path.section('.', 0, -2) : change.path);
        }
        return result;
    };
    Entry entry {++m_lastId, QDateTime::currentDateTime(), who, reason, changes, before};
    if (who == Who::User && reason.isEmpty() && !m_history.isEmpty() && m_mergeClock.isValid() && m_mergeClock.elapsed() < MERGE
            && m_history.last().who == who && m_history.last().reason.isEmpty() && places(changes) == places(m_history.last().changes)) {
        entry.before  = m_history.takeLast().before;
        entry.changes = state::diff(entry.before, m_state);
    }
    m_mergeClock.start();
    if (!entry.changes.isEmpty()) {
        m_history.append(entry);
    }
    while (m_history.size() > 500) {
        m_history.removeFirst();
    }
    emit stateChanged();
    emit historyChanged();
    for (auto output : m_traces.keys()) {
        updateTrace(output);
    }
    return toJson(changes);
}

void Controller::setPresets(const QJsonObject &data)
{
    m_presets.clear();
    for (const auto &name : data["presets"].toArray()) {
        m_presets.append(name.toString());
    }
    m_activePreset = data["activePreset"].toInt();
    emit presetsChanged();
}

/// Checks

void Controller::check(Who who, const QVector<state::Change> &changes, const QJsonObject &target, const QStringList &approved) const
{
    if (who != Who::Claude) {
        return;
    }
    QStringList actions;
    for (const auto &change : changes) {
        if (change.path.contains(".limiter.")) {
            actions.append(QString("%1: %2 → %3").arg(label(change.path), state::text(change.from), state::text(change.to)));
        }
    }
    // the test tone of the DSP is noise which OSM does not control: no ceiling, no fade-in, no time limit.
    // Turning it off is always free.
    const auto tone = target["testTone"].toObject(), oldTone = m_state.value("testTone").toObject();
    auto playing = tone["signal"].toString("off") != "off";
    if (playing && (tone["signal"] != oldTone["signal"] || tone["frequency"] != oldTone["frequency"])) {
        auto text = [](const QJsonObject & tone) {
            return tone["signal"].toString("off") == "sine" ? QString("sine %1 Hz").arg(tone["frequency"].toDouble())
                   : tone["signal"].toString("off");
        };
        actions.append(tr("Test tone of the DSP: %1 → %2. OSM's limits for noise (ceiling, fade-in, time limit) do not apply to it")
                       .arg(text(oldTone), text(tone)));
    }
    auto from = m_state.value("outputs").toArray(), to = target["outputs"].toArray();
    for (int i = 0; i < to.size(); ++i) {
        actions += m_speakers->questions(i + 1, from.at(i).toObject(), to.at(i).toObject());
    }
    control::NeedsApproval::require(actions, approved);
}

QString Controller::unknownLimits(const QVector<state::Change> &changes) const
{
    QStringList list;
    for (const auto &change : changes) {
        auto highPass = change.path.contains(".highPass.");
        if (!highPass && !change.path.contains(".lowPass.")) {
            continue;
        }
        auto output = state::channel(change.path) + 1;
        auto text   = QString("%1 of output %2").arg(highPass ? "high pass" : "low pass").arg(output);
        if (!m_speakers->output(output).contains(highPass ? "highPassMin" : "lowPassMax") && !list.contains(text)) {
            list.append(text);
        }
    }
    return list.isEmpty() ? QString() : "the limit of the speaker is unknown for: " + list.join(", ")
           + ". If a speaker is connected, ask for its model or limit (dsp_speaker) before there is signal on it";
}

void Controller::checkValue(const QString &path, const QJsonValue &value) const
{
    auto name    = state::generic(path);
    auto range   = m_description.value("ranges").toObject().value(name).toObject();
    auto choices = m_description.value("choices").toObject().value(name).toArray();
    if (!range.isEmpty() && value.isDouble()) {
        auto min = range["min"].toDouble(), max = range["max"].toDouble();
        if (value.toDouble() < min || value.toDouble() > max) {
            throw Error(QString("%1 = %2 is not possible, the DSP allows %3 to %4 %5").arg(path, state::text(value)).arg(min).arg(max)
                        .arg(range["unit"].toString()));
        }
    }
    if (!choices.isEmpty() && !choices.contains(value)) {
        throw Error(QString("%1 = %2 is not possible, choices: %3").arg(path, state::text(value), state::text(choices).replace("+", ", ")));
    }
    if (path.endsWith(".sources")) {
        auto inputs = m_state.value("inputs").toArray().size();
        for (const auto &source : value.toArray()) {
            if (source.toInt() < 1 || source.toInt() > inputs) {
                throw Error(QString("%1: inputs count from 1 to %2").arg(path).arg(inputs));
            }
        }
    }
    if (path.endsWith(".name") && value.toString().size() > m_description.value("channelName").toInt()) {
        throw Error(QString("%1: at most %2 characters").arg(path).arg(m_description.value("channelName").toInt()));
    }
}

QJsonObject Controller::applied(const QJsonObject &current, const QJsonObject &changes) const
{
    // these belong to the single channel, everything else is the same for linked ones
    static const QStringList OWN {"name", "sources", "link"};
    auto result = current;
    auto prefix = [](const QString & path) {
        return path.section('.', 0, 0).remove(QRegularExpression("\\d+$"));
    };
    auto list = [](const QString & kind) {
        return QString(kind == "in" ? "inputs" : "outputs");
    };

    for (auto it = changes.begin(); it != changes.end(); ++it) {
        checkValue(it.key(), it.value());
        if (!it.key().endsWith(".link")) {
            continue;
        }
        state::set(result, it.key(), it.value());
        auto kind     = list(prefix(it.key()));
        auto number   = state::channel(it.key()) + 1;
        auto leader   = it.value().toInt();
        auto channels = result[kind].toArray();
        if (leader == number) {
            continue;
        }
        if (leader < 1 || leader > number || channels[leader - 1].toObject().value("link").toInt() != leader) {
            throw Error(it.key() + ": number of the first channel of the group, or the own number for no link");
        }
        // linked means equal, so the settings of the first channel are taken over
        auto channel = channels[leader - 1].toObject();
        for (const auto &key : OWN) {
            auto own = channels[number - 1].toObject().value(key);
            if (own.isUndefined()) {
                channel.remove(key);
            } else {
                channel[key] = own;
            }
        }
        channels[number - 1] = channel;
        result[kind] = channels;
    }

    for (auto it = changes.begin(); it != changes.end(); ++it) {
        if (it.key().endsWith(".link")) {
            continue;
        }
        state::set(result, it.key(), it.value());
        auto number = state::channel(it.key());
        auto rest   = it.key().section('.', 1);
        if (number < 0 || OWN.contains(rest)) {
            continue;
        }
        auto channels = result[list(prefix(it.key()))].toArray();
        auto link     = channels[number].toObject().value("link");
        for (int i = 0; i < channels.size() && !link.isUndefined(); ++i) {
            if (i != number && channels[i].toObject().value("link") == link) {
                state::set(result, QString("%1%2.%3").arg(prefix(it.key())).arg(i + 1).arg(rest), it.value());
            }
        }
    }
    for (auto it = changes.begin(); it != changes.end(); ++it) {
        if (state::get(result, it.key()) != it.value()) {
            throw Error(it.key() + " belongs to a linked channel, linked channels cannot have different values");
        }
    }
    return result;
}

const Controller::Entry &Controller::entry(int id) const
{
    for (const auto &entry : m_history) {
        if (entry.id == id) {
            return entry;
        }
    }
    throw Error(QString("there is no change with the id %1").arg(id));
}

Controller::Prepare Controller::undone(int id) const
{
    return [this, id](QJsonObject current) {
        for (const auto &change : entry(id).changes) {
            state::set(current, change.path, change.from);
        }
        return current;
    };
}

Controller::Prepare Controller::before(int id) const
{
    return [this, id](const QJsonObject &) {
        return entry(id).before;
    };
}

/// Backups

QString Controller::backupFolder()
{
    return QFileInfo(workingfolder::controlFilePath()).absolutePath() + "/dsp-backups";
}

QStringList Controller::backups() const
{
    auto files = QDir(backupFolder()).entryList({"*.json"}, QDir::Files, QDir::Name);
    std::reverse(files.begin(), files.end());
    return files;
}

QString Controller::writeBackup(const QString &what, const QJsonObject &state, const QString &raw) const
{
    QDir().mkpath(backupFolder());
    auto now  = QDateTime::currentDateTime();
    auto name = now.toString("yyyy-MM-dd_HH-mm-ss-zzz ") + QString(what).remove(QRegularExpression("[^\\w .-]")) + ".json";
    QJsonObject data {{"device", m_description.value("name")}, {"time", now.toString(Qt::ISODate)}, {"content", what}, {"state", state}};
    if (!raw.isEmpty()) {
        data["raw"] = raw;
    }
    QSaveFile file(backupFolder() + "/" + name);
    if (!file.open(QIODevice::WriteOnly) || file.write(QJsonDocument(data).toJson()) < 0 || !file.commit()) {
        throw Error("could not write the backup " + file.fileName());
    }
    return name;
}

Controller::Prepare Controller::backup(const QString &name) const
{
    return [this, name](const QJsonObject &) {
        QFile file(backupFolder() + "/" + name);
        if (!backups().contains(name) || !file.open(QIODevice::ReadOnly)) {
            throw Error("there is no backup " + name);
        }
        auto data = QJsonDocument::fromJson(file.readAll()).object();
        if (data["device"] != m_description.value("name")) {
            throw Error("this backup is from another device: " + data["device"].toString());
        }
        // the raw data do not depend on how a former version has understood them
        auto raw = QByteArray::fromHex(data["raw"].toString().toLatin1());
        return raw.isEmpty() ? data["state"].toObject() : m_device->fromRaw(raw);
    };
}

/// User interface

QVariantMap Controller::stateMap() const
{
    try {
        return applied(m_state, m_edits).toVariantMap();
    } catch (const std::exception &) {
        return m_state.toVariantMap();
    }
}

void Controller::set(const QString &path, const QVariant &value)
{
    m_edits[path] = QJsonValue::fromVariant(value);
    emit stateChanged();
    if (!m_editsQueued) {
        m_editsQueued = true;
        flushEdits();
    }
}

void Controller::flushEdits()
{
    auto sent = std::make_shared<QJsonObject>();
    change(Who::User, {}, [this, sent](const QJsonObject & current) {
        *sent         = m_edits;
        m_editsQueued = false;
        return applied(current, m_edits);
    }, [this, sent](const QJsonObject &, const QString & error) {
        // what was edited again in the meantime is still on its way
        for (auto it = sent->begin(); it != sent->end(); ++it) {
            if (m_edits.value(it.key()) == it.value()) {
                m_edits.remove(it.key());
            }
        }
        if (sent->isEmpty()) {
            m_edits       = {};
            m_editsQueued = false;
        }
        forUser()({}, error);
        emit stateChanged();
    });
}

void Controller::undo(int id)
{
    change(Who::User, tr("Undo"), undone(id), forUser());
}

void Controller::goBack(int id)
{
    change(Who::User, tr("Back to an earlier state"), before(id), forUser());
}

void Controller::recallPreset(int number)
{
    recall(Who::User, number, {}, forUser());
}

void Controller::storePreset(int number, const QString &name)
{
    store(Who::User, number, name, forUser());
}

void Controller::restore(const QString &name)
{
    change(Who::User, tr("Backup restored: %1").arg(name), backup(name), forUser());
}

void Controller::backUp()
{
    enqueue(forUser(), [this](const Reply & end) {
        requireConnection();
        writeBackup("manual", m_state, m_raw);
        emit presetsChanged();
        end({}, {});
    });
}

void Controller::openBackupFolder() const
{
    QDir().mkpath(backupFolder());
    QDesktopServices::openUrl(QUrl::fromLocalFile(backupFolder()));
}

int Controller::resultPreset() const
{
    return m_settings->value("resultPreset", 0).toInt();
}

void Controller::setResultPreset(int number)
{
    m_settings->setValue("resultPreset", number);
    emit presetsChanged();
}

QVariantMap Controller::proposal() const
{
    return m_proposal.toVariantMap();
}

void Controller::applyProposal()
{
    auto changes = m_proposal.value("values").toObject();
    change(Who::User, m_proposal.value("reason").toString(), [this, changes](const QJsonObject & current) {
        return applied(current, changes);
    }, [this](const QJsonObject & result, const QString & error) {
        forUser()(result, error);
        if (error.isEmpty()) {
            clearProposal();
        }
    });
}

void Controller::clearProposal()
{
    m_proposal = {};
    emit proposalChanged();
}

QString Controller::label(const QString &path) const
{
    auto channel = state::channel(path);
    auto rest    = path.section('.', channel < 0 ? 0 : 1);
    rest.replace(QRegularExpression("^eq(\\d+)\\."), "EQ \\1 ").replace('.', ' ');
    rest.replace("highPass", tr("high pass")).replace("lowPass", tr("low pass"));
    rest.replace(" bypass", tr(" off")).replace("eqBypass", tr("EQ off"));
    if (channel < 0) {
        return rest;
    }
    auto kind = path.startsWith("in") ? "inputs" : "outputs";
    auto name = m_state.value(kind).toArray().at(channel).toObject().value("name").toString();
    return QString("%1 %2 %3: %4").arg(path.startsWith("in") ? tr("In") : tr("Out")).arg(channel + 1).arg(name, rest);
}

static QJsonArray toChangeList(const QVector<state::Change> &changes)
{
    QJsonArray list;
    for (const auto &change : changes) {
        list.append(QJsonObject {{"value", change.path}, {"from", change.from}, {"to", change.to}});
    }
    return list;
}

QJsonArray Controller::toJson(const QVector<state::Change> &changes)
{
    return toChangeList(changes);
}

QJsonObject Controller::toJson(const Entry &entry)
{
    auto who = entry.who == Who::User ? "user" : entry.who == Who::Claude ? "claude" : "device";
    return {
        {"id", entry.id}, {"time", entry.time.toString("HH:mm:ss")}, {"who", who}, {"reason", entry.reason},
        {"changes", toChangeList(entry.changes)}
    };
}

QVariantList Controller::history() const
{
    QVariantList list;
    for (const auto &entry : m_history) {
        list.prepend(toJson(entry).toVariantMap());
    }
    return list;
}

/// Curves

QVariantList Controller::curve(int output, int points, const QString &kind) const
{
    QJsonObject state;
    try {
        state = kind == "proposal" ? m_proposal.value("state").toObject() : applied(m_state, m_edits);
    } catch (const std::exception &) {
        state = m_state;
    }
    auto channel = state["outputs"].toArray().at(output - 1).toObject();
    if (kind.startsWith("band")) {
        channel = {{"eq", QJsonArray {channel["eq"].toArray().at(kind.mid(4).toInt() - 1)}}};
    }
    QVariantList values;
    auto rate = m_description.value("sampleRate").toDouble(48000);
    for (int i = 0; i < points && !channel.isEmpty(); ++i) {
        auto frequency = 20 * std::pow(1000, i / (points - 1.));
        values.append(20 * std::log10(std::max(std::abs(response(channel, frequency, rate, false)), 1e-6)));
    }
    return values;
}

QJsonObject Controller::curveFor(const QJsonObject &params) const
{
    auto state   = applied(m_state, params["changes"].toObject());
    auto number  = params["output"].toInt();
    auto output  = state["outputs"].toArray().at(number - 1).toObject();
    if (output.isEmpty()) {
        throw Error(QString("there is no output %1").arg(number));
    }
    auto from = params["fmin"].toDouble(20), to = params["fmax"].toDouble(20000), perOctave = params["resolution"].toDouble(12);
    if (from <= 0 || to <= from || perOctave <= 0 || std::log2(to / from) * perOctave > 5000) {
        throw Error("invalid range of frequencies");
    }
    QJsonArray rows;
    auto rate = m_description.value("sampleRate").toDouble(48000);
    for (int i = 0;; ++i) {
        auto frequency = from * std::pow(2, i / perOctave);
        if (frequency > to * 1.0001) {
            break;
        }
        auto value = response(output, frequency, rate, params["delay"].toBool(true));
        rows.append(QJsonArray {frequency, 20 * std::log10(std::max(std::abs(value), 1e-6)), std::arg(value) * 180 / 3.14159265358979});
    }
    return {{"name", output["name"]}, {"rows", rows}};
}

//! the points a trace gets: those of another trace, without one 48 per octave
static std::vector<float> traceFrequencies(const Shared::Source &like)
{
    std::vector<float> frequencies;
    if (like) {
        like->lock();
        for (unsigned int i = 0; i < like->frequencyDomainSize(); ++i) {
            frequencies.push_back(like->frequency(i));
        }
        like->unlock();
    }
    if (frequencies.size() < 2 || frequencies.back() <= 0) { // a measurement without data has no frequencies yet
        frequencies.clear();
        for (int i = 0; i < 540; ++i) {
            frequencies.push_back(static_cast<float>(10 * std::pow(2, i / 48.)));
        }
    }
    return frequencies;
}

static std::vector<Abstract::Data::FTData> traceData(const QJsonObject &output, double rate, const std::vector<float> &frequencies)
{
    std::vector<Abstract::Data::FTData> data(frequencies.size());
    for (size_t i = 0; i < data.size(); ++i) {
        // a filter has no phase at 0 Hz
        auto value = response(output, std::max(frequencies[i], 0.1f), rate);
        auto point = &data[i];
        point->frequency = frequencies[i];
        point->module    = point->magnitude = static_cast<float>(std::abs(value));
        point->phase.polar(static_cast<float>(std::arg(value)));
        point->coherence   = 1;
        point->meanSquared = 0;
    }
    return data;
}

Shared::Source Controller::liveMeasurement() const
{
    for (auto &source : m_sourceList->items()) {
        if (source && source->active() && std::dynamic_pointer_cast<Measurement>(source)) {
            return source;
        }
    }
    return Shared::Source {nullptr};
}

void Controller::addTrace(int output)
{
    auto channel = m_state.value("outputs").toArray().at(output - 1).toObject();
    if (channel.isEmpty()) {
        return;
    }
    auto trace = createTrace(channel, tr("DSP out %1 %2").arg(output).arg(channel["name"].toString()),
                             tr("Calculated from the settings of the DSP, not measured"));
    m_traces[output] = std::static_pointer_cast<Abstract::Source>(trace);
}

Shared::Source Controller::createTrace(const QJsonObject &output, const QString &name, const QString &notes) const
{
    auto rate  = m_description.value("sampleRate").toDouble(48000);
    auto trace = std::make_shared<Stored>();
    trace->fromJSON({{"name", name}, {"sampleRate", rate}, {"active", true}, {"notes", notes}});
    trace->setFrequencyDomainData(traceData(output, rate, traceFrequencies(liveMeasurement())));
    Shared::Source source {std::static_pointer_cast<Abstract::Source>(trace)};
    m_sourceList->appendItem(source, true);
    return source;
}

void Controller::updateTrace(int output)
{
    auto trace = std::dynamic_pointer_cast<Stored>(m_traces[output].lock());
    if (!trace) {
        m_traces.remove(output);
        return;
    }
    std::vector<float> frequencies(trace->frequencyDomainSize());
    for (unsigned int i = 0; i < frequencies.size(); ++i) {
        frequencies[i] = trace->frequency(i);
    }
    auto data = traceData(m_state.value("outputs").toArray().at(output - 1).toObject(),
                          m_description.value("sampleRate").toDouble(48000), frequencies);
    trace->lock();
    trace->setFrequencyDomainData(std::move(data));
    trace->unlock();
    emit trace->readyRead();
}

/// Claude

QJsonArray Controller::news()
{
    QJsonArray list;
    for (const auto &entry : m_history) {
        if (entry.id > m_newsId && entry.who != Who::Claude) {
            list.append(toJson(entry));
        }
    }
    m_newsId = m_lastId;
    return list;
}

void Controller::request(const QString &method, const QJsonObject &params, const QStringList &approved, const Reply &answer)
{
    Reply reply = [this, answer](QJsonObject result, const QString & error) {
        if (error.isEmpty()) {
            auto list = news();
            if (!list.isEmpty()) {
                result["userChanges"] = list;
            }
        }
        answer(result, error);
    };
    auto reason = params["reason"].toString();
    auto apply  = [this, changes = params["changes"].toObject()](const QJsonObject & current) {
        return applied(current, changes);
    };

    if (method == "dsp_state") {
        QJsonObject speakers = QJsonObject::fromVariantMap(m_speakers->outputs());
        QJsonObject result {
            {"connected", m_connected}, {"status", statusText()}, {"deviceType", deviceType()}, {"speakers", speakers}
        };
        if (m_connected) {
            result["state"]        = m_state;
            result["levels"]       = QJsonObject::fromVariantMap(m_levels);
            result["presets"]      = QJsonArray::fromStringList(m_presets);
            result["activePreset"] = m_activePreset;
            result["resultPreset"] = resultPreset();
        }
        reply(result, {});
    } else if (method == "dsp_describe") {
        reply(m_description, {});
    } else if (method == "dsp_history") {
        QJsonArray list;
        for (const auto &entry : m_history) {
            list.append(toJson(entry));
        }
        reply({{"history", list}, {"backups", QJsonArray::fromStringList(backups())}}, {});
    } else if (method == "dsp_apply") {
        change(Who::Claude, reason, apply, [this, reply](const QJsonObject & result, const QString & error) {
            if (error.isEmpty() && !m_proposal.isEmpty()) {
                clearProposal();
            }
            reply(result, error);
        }, approved);
    } else if (method == "dsp_undo") {
        change(Who::Claude, reason.isEmpty() ? tr("Undo") : reason, undone(params["id"].toInt()), reply, approved);
    } else if (method == "dsp_go_back") {
        change(Who::Claude, reason.isEmpty() ? tr("Back to an earlier state") : reason, before(params["id"].toInt()), reply, approved);
    } else if (method == "dsp_restore") {
        auto file = params["backup"].toString();
        auto text = tr("Backup restored: %1").arg(file);
        change(Who::Claude, reason.isEmpty() ? text : text + ": " + reason, backup(file), reply, approved);
    } else if (method == "dsp_recall") {
        recall(Who::Claude, params["preset"].toInt(-1), reason, reply, approved);
    } else if (method == "dsp_store") {
        store(Who::Claude, params["preset"].toInt(-1), params["name"].toString(), reply, approved);
    } else if (method == "dsp_read_preset") {
        enqueue(reply, [this, number = params["preset"].toInt(-1)](const Reply & end) {
            requireConnection();
            requirePreset(number);
            content(number, [this, end](const QJsonObject & content, const QString & error) {
                end({{"state", content}, {"differences", toJson(state::diff(m_state, content))}}, error);
            });
        });
    } else if (method == "dsp_test_user" && (forcedType() == "simulated" || forcedType() == "mini-test")) {
        // plays the user in the tests, never with a real DSP
        auto values = params["set"].toObject();
        for (auto it = values.begin(); it != values.end(); ++it) {
            set(it.key(), it.value().toVariant());
        }
        answer({{"error", m_error}}, {});
    } else if (method == "dsp_device") {
        changeDevice(params["type"].toString(), reply);
    } else {
        // these only calculate
        attempt(reply, [&]() {
            requireConnection();
            if (method == "dsp_curve") {
                reply(curveFor(params), {});
            } else if (method == "dsp_trace") {
                auto output = params["output"].toInt();
                if (output < 1 || output > m_state.value("outputs").toArray().size()) {
                    throw Error(QString("there is no output %1").arg(output));
                }
                if (params.contains("changes")) {
                    // a plan: stays as it is when the DSP changes
                    auto channel = applied(m_state, params["changes"].toObject())["outputs"].toArray().at(output - 1).toObject();
                    auto trace = createTrace(channel, params["name"].toString(tr("DSP out %1 plan").arg(output)),
                                             tr("Calculated, planned settings of the DSP: ")
                                             + QJsonDocument(params["changes"].toObject()).toJson(QJsonDocument::Compact));
                    reply({{"trace", trace.uuid().toString()}}, {});
                    return;
                }
                addTrace(output);
                reply({{"trace", Shared::Source(m_traces[output].lock()).uuid().toString()}}, {});
            } else if (method == "dsp_propose") {
                auto values = params["changes"].toObject();
                auto target = m_device->rounded(apply(m_state));
                m_proposal  = {{"reason", reason}, {"values", values}, {"changes", toJson(state::diff(m_state, target))}, {"state", target}};
                emit proposalChanged();
                reply({{"changes", m_proposal.value("changes")}}, {});
            } else if (method == "dsp_speaker") {
                auto output = params["output"].toInt();
                if (output < 1 || output > m_state.value("outputs").toArray().size()) {
                    throw Error(QString("there is no output %1").arg(output));
                }
                const auto values = params["values"].toObject();
                QStringList actions;
                for (auto key : {"highPassMin", "lowPassMax"}) {
                    auto old   = m_speakers->output(output).value(key);
                    auto value = values.value(key);
                    // entering a limit where none was known is free, Claude takes it from the datasheet;
                    // "none" lets every filter change pass without a popup, so that needs Arne, also from unknown
                    auto changed = !old.isUndefined() && old != value;
                    auto opened  = old.isUndefined() && value.toString() == "none";
                    if (values.contains(key) && (changed || opened)) {
                        actions.append(tr("Out %1, limit of the speaker for the %2: %3 → %4").arg(output)
                                       .arg(QString(key) == "highPassMin" ? tr("high pass") : tr("low pass"),
                                            old.isUndefined() ? tr("unknown") : state::text(old),
                                            value.isNull() || value.toString("-").isEmpty() ? tr("unknown") : state::text(value)));
                    }
                }
                control::NeedsApproval::require(actions, approved);
                m_speakers->set(output, values);
                reply(m_speakers->output(output), {});
            } else {
                throw Error("unknown method: " + method);
            }
        });
    }
}

} // namespace dsp
