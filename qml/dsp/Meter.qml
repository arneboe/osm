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
 * Level of a channel from -60 to +20.
 */
Item {
    property var level
    readonly property real shown: level === undefined || level === null || isNaN(level) ? -60 : Math.max(-60, Math.min(20, level))

    implicitHeight: 6

    Rectangle {
        anchors.fill: parent
        radius: 3
        color: Material.foreground
        opacity: 0.12
    }

    Rectangle {
        height: parent.height
        width: parent.width * (parent.shown + 60) / 80
        radius: 3
        color: parent.shown > 12 ? Material.color(Material.Red) : parent.shown > 4 ? Material.color(Material.Orange) : Material.color(Material.Green)
        Behavior on width { NumberAnimation { duration: 90 } }
    }
}
