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
import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Controls.Material 2.15
import QtQuick.Layouts 1.12

/**
 * One of several possible values, the list comes from the driver.
 */
ComboBox {
    property string path
    property string value
    property var choices: (dspWindow.device.choices ? dspWindow.device.choices[dspWindow.generic(path)] : undefined) || []

    function current() {
        return choices.indexOf(value);
    }

    implicitHeight: 34
    Layout.preferredWidth: 112
    font.pixelSize: 13
    flat: true
    model: choices.map(dspWindow.choiceName)
    currentIndex: current()
    onActivated: {
        dsp.set(path, choices[index]);
        currentIndex = Qt.binding(current);
    }
}
