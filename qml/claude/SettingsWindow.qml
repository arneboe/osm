/**
 *  OSM
 *  Copyright (C) 2018  Pavel Smokotnin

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
import QtQuick.Window 2.15
import QtQuick.Controls 2.15
import QtQuick.Controls.Material 2.15
import QtQuick.Layouts 1.12

/**
 * Settings for the work with Claude. A window of its own, so that the charts stay visible.
 */
Window {
    id: settingsWindow

    property alias page : tabs.currentIndex

    title: qsTr("Settings - Open Sound Meter")
    width: 560
    height: 520
    minimumWidth: 480
    minimumHeight: 360
    flags: Qt.Dialog

    function open() {
        show();
        raise();
        requestActivate();
    }

    Shortcut {
        sequence: "Esc"
        onActivated: settingsWindow.close()
    }

    Page {
        anchors.fill: parent
        Material.theme: applicationAppearance.darkMode ? Material.Dark : Material.Light
        Material.accent: Material.Indigo

        header: TabBar {
            id: tabs
            TabButton { text: qsTr("Claude") }
            TabButton { text: qsTr("Limits") }
        }

        StackLayout {
            anchors.fill: parent
            anchors.margins: 20
            currentIndex: tabs.currentIndex

            ClaudePage {}
            LimitsPage {}
        }
    }
}
