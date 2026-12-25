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
#ifndef DSP_SPEAKERS_H
#define DSP_SPEAKERS_H

#include <memory>

#include <QJsonObject>
#include <QObject>
#include <QVariantMap>

class SourceList;

namespace dsp {

/**
 * What is connected to the outputs of the DSP, and within which limits Claude may change the crossover.
 * Belongs to the project, section "speakers". Outputs count from 1.
 *
 *   {"speaker": text, "highPassMin": Hz or "none", "lowPassMax": Hz or "none", "source": where the limits are from}
 *
 * Beyond a limit Claude needs the permission of the user. A limit which is missing is unknown, then there is no check.
 */
class Speakers : public QObject
{
    Q_OBJECT

    //! by number of the output
    Q_PROPERTY(QVariantMap outputs READ outputs NOTIFY changed)

public:
    explicit Speakers(std::shared_ptr<SourceList> sourceList, QObject *parent = nullptr);

    QVariantMap outputs() const
    {
        return m_outputs.toVariantMap();
    }
    QJsonObject output(int number) const
    {
        return m_outputs[QString::number(number)].toObject();
    }

    //! an empty value removes the entry. Throws Error if the value makes no sense
    void set(int output, const QJsonObject &values);
    //! for the user interface, false if the value makes no sense
    Q_INVOKABLE bool edit(int output, const QString &key, const QVariant &value);

    //! which limits these filters exceed, empty if none. A filter which is empty is not checked
    QStringList exceeded(int output, const QJsonObject &highPass, const QJsonObject &lowPass) const;

signals:
    void changed();

private:
    QString exceeded(int output, const char *limitName, const QString &what, const QJsonObject &filter, bool lowest) const;

    std::shared_ptr<SourceList> m_sourceList;
    QJsonObject m_outputs;
};

} // namespace dsp

#endif // DSP_SPEAKERS_H
