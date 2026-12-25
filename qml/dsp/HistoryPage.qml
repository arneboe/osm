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
 * Every change since the connection, newest first.
 */
ListView {
    id: list
    clip: true
    spacing: 14
    model: dsp.history
    ScrollBar.vertical: ScrollBar {}

    delegate: ColumnLayout {
        property var change: modelData
        width: list.width - 14
        spacing: 2

        RowLayout {
            Layout.fillWidth: true
            Label { text: change.time; opacity: 0.6 }
            Label {
                text: change.who === "claude" ? "Claude" : change.who === "user" ? qsTr("You") : qsTr("Device")
                font.bold: true
                color: change.who === "claude" ? Material.accent : Material.foreground
            }
            Label {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                text: change.reason
            }
            Button { flat: true; implicitHeight: 32; font.capitalization: Font.MixedCase; text: qsTr("Undo"); onClicked: dsp.undo(change.id) }
            Button {
                flat: true
                implicitHeight: 32
                font.capitalization: Font.MixedCase
                text: qsTr("Back to before")
                onClicked: dsp.goBack(change.id)
                ToolTip.visible: hovered
                ToolTip.delay: 600
                ToolTip.text: qsTr("Also takes back everything that was changed later")
            }
        }
        Repeater {
            // a recalled preset can change a hundred values
            model: change.changes.slice(0, 12)
            Label {
                leftPadding: 60
                font.pixelSize: 12
                textFormat: Text.PlainText
                text: dsp.label(modelData.value) + "   " + dspWindow.valueText(modelData.from) + " → " + dspWindow.valueText(modelData.to)
            }
        }
        Label {
            visible: change.changes.length > 12
            leftPadding: 60
            font.pixelSize: 12
            opacity: 0.6
            text: qsTr("and %1 more").arg(change.changes.length - 12)
        }
    }

    Label {
        anchors.centerIn: parent
        visible: list.count === 0
        opacity: 0.6
        text: qsTr("Nothing changed yet")
    }
}
