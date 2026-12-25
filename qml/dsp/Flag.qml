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
 * A value which is on or off.
 */
Button {
    property string path
    property bool value
    property color activeColor: Material.accent

    implicitHeight: 34
    implicitWidth: Math.max(38, contentItem.implicitWidth + 18)
    padding: 6
    font.pixelSize: 12
    font.capitalization: Font.MixedCase
    topInset: 4
    bottomInset: 4
    Material.foreground: value ? "white" : undefined
    background: Rectangle {
        radius: 3
        color: value ? activeColor : Qt.rgba(Material.foreground.r, Material.foreground.g, Material.foreground.b, parent.hovered ? 0.18 : 0.08)
    }
    onClicked: {
        if (path) {
            dsp.set(path, !value);
        }
    }
}
