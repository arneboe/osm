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
#ifndef CONTROL_CONTROLSERVER_H
#define CONTROL_CONTROLSERVER_H

#include <memory>

#include <QHash>
#include <QJsonArray>
#include <QJsonObject>
#include <QObject>
#include <QTcpServer>
#include <QVariantList>

#include "control/noise.h"
#include "control/objectaccess.h"

class QQuickWindow;
class QTcpSocket;
class Settings;
class SourceList;

namespace dsp {
class Controller;
}

namespace control {

class Approval;
class LevelLog;

/**
 * Local control interface, used by the bridge in /bridge.
 *
 * Listens on 127.0.0.1 on a free port. Port and a random token are written to control.json in the
 * OSM data folder. One JSON object per line:
 *
 *   request:  {"id": 1, "method": "get", "params": {...}}
 *   response: {"id": 1, "result": ...}  or  {"id": 1, "error": "text"}
 *   before that, if the user has to allow it first: {"id": 1, "waiting": true}
 *
 * The first request of a connection has to be "hello" with the token.
 * Everything runs in the GUI thread, just like the QML user interface.
 */
class ControlServer : public QObject
{
    Q_OBJECT

    //! Claude may connect. Stored on this computer
    Q_PROPERTY(bool enabled READ isEnabled WRITE setEnabled NOTIFY stateChanged)
    Q_PROPERTY(bool connected READ isConnected NOTIFY stateChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY stateChanged)
    //! what Claude did, newest first: time, text, refused
    Q_PROPERTY(QVariantList activity READ activity NOTIFY activityChanged)
    //! noise started by Claude, empty if there is none
    Q_PROPERTY(QString noiseText READ noiseText NOTIFY noiseChanged)

public:
    ControlServer(Settings *settings, std::shared_ptr<SourceList> sourceList, QObject *parent = nullptr);
    ~ControlServer() override;

    //! objects from main.cpp which can be addressed by name
    void addTarget(const QString &name, QObject *object);
    void setNoise(Noise *noise);
    void setDsp(dsp::Controller *dsp);
    void setApproval(Approval *approval);
    //! main window, gives access to the charts
    void setWindow(QObject *window);

    //! starts listening, if the user has not turned it off
    void start();

    bool isEnabled() const;
    void setEnabled(bool enabled);
    bool isConnected() const;
    QString statusText() const;
    QVariantList activity() const;
    QString noiseText() const;

    Q_INVOKABLE void clearActivity();
    //! STOP button of the user
    Q_INVOKABLE void stopNoise();

signals:
    void stateChanged();
    void activityChanged();
    void noiseChanged();

private:
    static constexpr int MAX_REQUEST_SIZE = 1024 * 1024;
    static constexpr int MAX_ACTIVITY     = 200;
    static constexpr int MAX_RECORDING    = 60;         //!< s
    static constexpr int MAX_CHUNK        = 256 * 1024; //!< samples per answer

    struct Target {
        QObject       *object = nullptr;
        Shared::Source source;          //!< keeps a source alive while it is used
    };

    void onNewConnection();
    void onReadyRead(QTcpSocket *socket);
    //! approved: actions which the user has allowed for this request
    void execute(const QString &method, QJsonObject params, const QJsonValue &id, QTcpSocket *socket, const QStringList &approved = {});
    //! requests for the DSP, the answer comes later
    void requestDsp(const QString &method, const QJsonObject &params, const QJsonValue &id, QTcpSocket *socket,
                    const QStringList &approved = {});
    //! shows the popup, repeats the request if the user allows it
    void askUser(const QString &method, const QJsonObject &params, const QJsonValue &id, QTcpSocket *socket, const QStringList &actions);
    //! a request which changes something, for the list in the settings window
    bool isChange(const QString &method) const;
    void reply(QTcpSocket *socket, const QJsonValue &id, const QJsonValue &result, const QString &error = {});
    bool listen();
    void close();
    bool writeEndpointFile() const;
    void removeEndpointFile() const;

    void log(const QString &text, bool refused = false);
    QString describeCall(const QString &method, const QJsonObject &params) const;
    QString displayName(const QJsonValue &value) const;

    QJsonValue handle(const QString &method, const QJsonObject &params, QTcpSocket *socket, const QStringList &approved);
    //! the limits for noise belong to the user
    void requireLimits(const QJsonObject &values, const QStringList &approved) const;
    //! loading a project or a new one replaces the limits for noise and those of the speakers
    void requireProject(const QString &invoked, const QJsonArray &arguments, const QStringList &approved) const;
    QString limitText(const QString &key, const QJsonValue &from, const QJsonValue &to) const;
    QJsonObject status() const;
    QJsonArray  sources(SourceList *list) const;
    QJsonObject image(const QJsonObject &params) const;
    //! exact values of a trace, each column as base64 of 32 bit floats (little endian)
    QJsonObject data(const QJsonObject &params) const;
    QJsonArray  devices() const;
    //! mic and reference as recorded signals, only in memory and only while there is noise
    QJsonObject startRecording(const QJsonObject &params, QTcpSocket *socket);
    QJsonObject recordingState() const;
    QJsonObject recordingData(const QJsonObject &params) const;
    void        deleteRecording();

    Target      target(const QString &name) const;
    QObject    *chart(int number) const;

    Settings                   *m_settings;
    std::shared_ptr<SourceList> m_sourceList;
    QHash<QString, QObject *>   m_targets;
    Noise                      *m_noise  = nullptr;
    dsp::Controller            *m_dsp    = nullptr;
    Approval                   *m_approval = nullptr;
    LevelLog                   *m_levelLog;
    Shared::Source              m_recorded;             //!< measurement with a recording
    QTcpSocket                 *m_recorder = nullptr;   //!< who asked for it
    QObject                    *m_window = nullptr;
    QTcpServer                  m_server;
    QString                     m_token;
    QHash<QTcpSocket *, bool>   m_authorized;
    QString                     m_error;
    QVariantList                m_activity;
    ObjectAccess                m_access;
};

} // namespace control

#endif // CONTROL_CONTROLSERVER_H
