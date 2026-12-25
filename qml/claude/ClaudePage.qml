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
import QtQuick.Controls 2.15
import QtQuick.Controls.Material 2.15
import QtQuick.Layouts 1.12

ColumnLayout {
    spacing: 10

    RowLayout {
        Layout.fillWidth: true

        Switch {
            text: qsTr("Claude may connect")
            checked: claudeControl.enabled
            onToggled: claudeControl.enabled = checked
        }

        Item {
            Layout.fillWidth: true
        }

        Rectangle {
            width: 9
            height: width
            radius: width / 2
            color: claudeControl.connected ? "#4CAF50" : "#9E9E9E"
        }

        Label {
            text: claudeControl.statusText
        }
    }

    Switch {
        text: qsTr("Show chats which are open in VS Code live (needs /rc there)")
        checked: claudeChat.useLive
        onToggled: claudeChat.useLive = checked
    }

    RowLayout {
        Layout.fillWidth: true

        Label {
            Layout.fillWidth: true
            text: qsTr("What Claude did")
            font.bold: true
        }

        Button {
            text: qsTr("Clear")
            flat: true
            enabled: list.count > 0
            onClicked: claudeControl.clearActivity()
        }
    }

    ListView {
        id: list
        Layout.fillWidth: true
        Layout.fillHeight: true
        clip: true
        spacing: 4
        model: claudeControl.activity
        ScrollBar.vertical: ScrollBar {}

        delegate: RowLayout {
            width: list.width - 12
            spacing: 10

            Label {
                Layout.alignment: Qt.AlignTop
                text: modelData.time
                opacity: 0.6
            }

            Label {
                Layout.fillWidth: true
                text: modelData.text
                textFormat: Text.PlainText
                wrapMode: Text.Wrap
                color: modelData.refused ? Material.color(Material.Red) : Material.foreground
            }
        }

        Label {
            anchors.centerIn: parent
            visible: list.count === 0
            opacity: 0.6
            text: qsTr("Nothing yet")
        }
    }
}
