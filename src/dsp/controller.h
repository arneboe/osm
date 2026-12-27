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
#ifndef DSP_CONTROLLER_H
#define DSP_CONTROLLER_H

#include <functional>
#include <memory>

#include <QDateTime>
#include <QElapsedTimer>
#include <QJsonObject>
#include <QObject>
#include <QQueue>
#include <QStringList>
#include <QThread>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>

#include "dsp/device.h"
#include "shared/source_shared.h"

class Settings;
class SourceList;

namespace control {
class Noise;
}

namespace dsp {

class Speakers;

/**
 * The DSP for the user interface and for Claude: connection, settings, presets, list of changes.
 *
 * The device works in a thread of its own. Operations wait in a queue, each one is: check, stop the noise of Claude
 * if necessary, write, read back, compare. What the device reports afterwards is the truth.
 *
 * Rules for Claude, checked here (the driver checks the limiter once more; limits of speakers which a project brings along
 * are checked by control::ControlServer when it is loaded). Everything is allowed, but the user has to permit these
 * actions first, see control::Approval:
 *  - any change of a limiter
 *  - high pass and low pass beyond the limits in Speakers, changing such a limit, and setting one to "none"
 *  - turning off a high pass or low pass or letting more through while the limit is unknown
 *  - turning on or changing the test tone, which no limit for noise covers. Turning it off is free
 *  - overwriting a preset of the user, recalling a preset with unknown content
 */
class Controller : public QObject
{
    Q_OBJECT

    //! "mini", "simulated" or "off". Stored on this computer
    Q_PROPERTY(QString deviceType READ deviceType WRITE setDeviceType NOTIFY connectionChanged)
    Q_PROPERTY(QVariantList deviceTypes READ deviceTypes CONSTANT)
    Q_PROPERTY(bool connected READ isConnected NOTIFY connectionChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY connectionChanged)
    //! see Device::description()
    Q_PROPERTY(QVariantMap description READ description NOTIFY connectionChanged)
    //! see state.h. Contains edits of the user which are still on their way
    Q_PROPERTY(QVariantMap state READ stateMap NOTIFY stateChanged)
    Q_PROPERTY(QVariantMap levels READ levels NOTIFY levelsChanged)
    Q_PROPERTY(QStringList presets READ presets NOTIFY presetsChanged)
    Q_PROPERTY(int activePreset READ activePreset NOTIFY presetsChanged)
    //! preset which Claude may overwrite without asking, 0: only free ones. Stored on this computer
    Q_PROPERTY(int resultPreset READ resultPreset WRITE setResultPreset NOTIFY presetsChanged)
    Q_PROPERTY(QStringList backups READ backups NOTIFY presetsChanged)
    //! newest first: id, time, who, reason, changes
    Q_PROPERTY(QVariantList history READ history NOTIFY historyChanged)
    //! changes which Claude has not made yet: reason, changes, state. Empty if there are none
    Q_PROPERTY(QVariantMap proposal READ proposal NOTIFY proposalChanged)
    //! last thing that went wrong for the user
    Q_PROPERTY(QString error READ error NOTIFY errorChanged)

public:
    using Reply = std::function<void(const QJsonObject &result, const QString &error)>;

    Controller(Settings *settings, std::shared_ptr<SourceList> sourceList, Speakers *speakers, control::Noise *noise,
               QObject *parent = nullptr);
    ~Controller() override;

    void start();

    //! operation for Claude. The answer can come immediately or later. If the user has to allow something first, nothing is
    //! done and the result contains "approval", a list of actions. Then repeat it with these actions as approved
    void request(const QString &method, const QJsonObject &params, const QStringList &approved, const Reply &reply);

    QString deviceType() const;
    void setDeviceType(const QString &type);
    QVariantList deviceTypes() const;
    bool isConnected() const
    {
        return m_connected;
    }
    QString statusText() const;
    QVariantMap description() const
    {
        return m_description.toVariantMap();
    }
    QVariantMap stateMap() const;
    QVariantMap levels() const
    {
        return m_levels;
    }
    QStringList presets() const
    {
        return m_presets;
    }
    int activePreset() const
    {
        return m_activePreset;
    }
    int resultPreset() const;
    void setResultPreset(int number);
    QStringList backups() const;
    QVariantList history() const;
    QVariantMap proposal() const;
    QString error() const
    {
        return m_error;
    }

    // for the user interface
    //! several edits in a short time are sent together
    Q_INVOKABLE void set(const QString &path, const QVariant &value);
    Q_INVOKABLE void undo(int id);
    //! back to the settings before this change
    Q_INVOKABLE void goBack(int id);
    Q_INVOKABLE void recallPreset(int number);
    Q_INVOKABLE void storePreset(int number, const QString &name);
    Q_INVOKABLE void restore(const QString &backup);
    Q_INVOKABLE void backUp();
    Q_INVOKABLE void openBackupFolder() const;
    Q_INVOKABLE void applyProposal();
    Q_INVOKABLE void clearProposal();
    Q_INVOKABLE void clearError();
    //! magnitude in dB at logarithmic steps from 20 Hz to 20 kHz. Kind: "" now, "proposal", "band3" only this band
    Q_INVOKABLE QVariantList curve(int output, int points, const QString &kind = {}) const;
    //! puts the calculated curve into the list of traces, it follows later changes. It gets the same points as the first
    //! live measurement, so that math sources can combine both
    Q_INVOKABLE void addTrace(int output);
    //! which preset and whose settings are in a value: "out1.gain" -> "Out1 gain"
    Q_INVOKABLE QString label(const QString &path) const;

signals:
    void connectionChanged();
    void stateChanged();
    void levelsChanged();
    void presetsChanged();
    void historyChanged();
    void proposalChanged();
    void errorChanged();

private:
    static constexpr int TICK    = 100;     //!< ms between two level readings
    static constexpr int RETRY   = 3000;    //!< ms between attempts to connect
    static constexpr int REFRESH = 10000;   //!< ms, then look whether somebody else changed the DSP
    static constexpr int MERGE   = 3000;    //!< ms, edits of the same value within this time are one change

    enum class Who { User, Claude, Device };

    struct Entry {
        int                    id = 0;
        QDateTime              time;
        Who                    who = Who::User;
        QString                reason;
        QVector<state::Change> changes;
        QJsonObject            before;
    };

    //! calculates the wanted state from the current one, throws Error
    using Prepare = std::function<QJsonObject(const QJsonObject &current)>;

    void tick();
    void connectDevice();
    void connectionLost(const QString &error);
    //! executes a job in the thread of the device, the answer comes back in this thread
    void run(std::function<QJsonObject(Device &)> job, const Reply &done);
    //! operations one after the other. Each has to call the given function at its end
    void enqueue(const Reply &reply, std::function<void(const Reply &end)> operation);
    void next();
    //! waits until the noise of Claude is off
    void quiet(std::function<void(bool wasRunning)> then);

    void change(Who who, const QString &reason, const Prepare &prepare, const Reply &reply, const QStringList &approved = {});
    void recall(Who who, int number, const QString &reason, const Reply &reply, const QStringList &approved = {});
    void store(Who who, int number, const QString &name, const Reply &reply, const QStringList &approved = {});
    void changeDevice(const QString &type, const Reply &reply);
    //! of a preset, without recalling it. Not every device can do that, but what OSM has stored or recalled is known
    void content(int number, const Reply &done);
    void flushEdits();
    void refresh();

    void requireConnection() const;
    void requirePreset(int number) const;
    //! throws NeedsApproval
    void check(Who who, const QVector<state::Change> &changes, const QJsonObject &target, const QStringList &approved) const;
    //! crossover changes at outputs whose speaker limits are unknown, as a hint for Claude
    QString unknownLimits(const QVector<state::Change> &changes) const;
    void checkValue(const QString &path, const QJsonValue &value) const;
    //! state with changed values, linked channels follow
    QJsonObject applied(const QJsonObject &current, const QJsonObject &changes) const;
    Prepare undone(int id) const;
    Prepare before(int id) const;
    Prepare backup(const QString &file) const;
    const Entry &entry(int id) const;

    //! takes over what the device reports, notes the difference in the list. Returns the changes for Claude
    QJsonArray accept(const QJsonObject &data, Who who, const QString &reason);
    void setPresets(const QJsonObject &data);
    QString writeBackup(const QString &what, const QJsonObject &state, const QString &raw = {}) const;
    static QString backupFolder();

    static QJsonArray toJson(const QVector<state::Change> &changes);
    static QJsonObject toJson(const Entry &entry);
    //! what the user has done since the last answer to Claude
    QJsonArray news();
    QJsonObject curveFor(const QJsonObject &params) const;
    void updateTrace(int output);
    Shared::Source liveMeasurement() const;
    //! a new trace with the calculated curve of an output
    Shared::Source createTrace(const QJsonObject &output, const QString &name, const QString &notes) const;
    Reply forUser();

    Settings                   *m_settings;
    std::shared_ptr<SourceList> m_sourceList;
    Speakers                   *m_speakers;
    control::Noise             *m_noise;

    QThread                     m_thread;
    QObject                    *m_worker;
    std::shared_ptr<Device>     m_device;
    QTimer                      m_timer;
    QElapsedTimer               m_retryClock, m_refreshClock, m_mergeClock;
    QQueue<std::function<void()>> m_queue;
    bool                        m_busy       = false;
    bool                        m_polling    = false;
    int                         m_failures   = 0;

    bool                        m_connected  = false;
    QString                     m_status;
    QJsonObject                 m_description, m_state;
    QVariantMap                 m_levels;
    QString                     m_raw;              //!< as in Device::raw(), hexadecimal
    QStringList                 m_presets;
    QMap<int, QJsonObject>      m_known;            //!< contents of presets
    int                         m_activePreset = 0;
    QJsonObject                 m_edits;            //!< of the user, not yet sent
    bool                        m_editsQueued = false;
    QVector<Entry>              m_history;
    int                         m_lastId = 0, m_newsId = 0;
    QJsonObject                 m_proposal;
    QString                     m_error;
    QMap<int, std::weak_ptr<Abstract::Source>> m_traces;
};

} // namespace dsp

#endif // DSP_CONTROLLER_H
