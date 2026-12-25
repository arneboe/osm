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
import QtQuick.Window 2.15
import QtQuick.Controls 2.15
import QtQuick.Controls.Material 2.15
import QtQuick.Layouts 1.12

/**
 * Claude wants to do something which only the user may allow, see control::Approval.
 *
 * Stays in front, because the user may be working in another program while Claude waits. It never takes the keyboard, so
 * that somebody who is typing cannot allow something by accident.
 */
Window {
    id: approvalWindow

    property var question: claudeApproval.question
    property bool ready: false      //!< not at once, the popup may appear below a click which was meant for something else

    title: qsTr("Claude asks - Open Sound Meter")
    width: 460
    height: Math.min(content.implicitHeight + 40, Screen.desktopAvailableHeight - 80)
    flags: Qt.Dialog | Qt.WindowStaysOnTopHint | Qt.WindowDoesNotAcceptFocus | Qt.WindowTitleHint | Qt.CustomizeWindowHint | Qt.WindowCloseButtonHint
    // visible even if the main window is minimized
    Component.onCompleted: transientParent = null

    function update() {
        ready = false;
        if (question.id === undefined) {
            hide();
            return;
        }
        x = Screen.virtualX + (Screen.width - width) / 2;
        y = Screen.virtualY + (Screen.height - height) / 3;
        show();
        raise();
        delay.restart();
    }

    onQuestionChanged: update()
    onClosing: {
        if (question.id !== undefined) {
            claudeApproval.answer(question.id, false);
        }
    }

    Timer {
        id: delay
        interval: 700
        onTriggered: approvalWindow.ready = true
    }

    Page {
        anchors.fill: parent
        Material.theme: applicationAppearance.darkMode ? Material.Dark : Material.Light
        Material.accent: Material.Indigo

        ColumnLayout {
            id: content
            anchors.fill: parent
            anchors.margins: 20
            spacing: 12

            Label {
                text: qsTr("Claude wants to do this:")
                font.bold: true
            }
            ScrollView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                Layout.preferredHeight: Math.min(actions.implicitHeight, 300)
                clip: true
                contentWidth: availableWidth

                Label {
                    id: actions
                    width: approvalWindow.width - 40
                    wrapMode: Text.Wrap
                    textFormat: Text.PlainText
                    font.pixelSize: 15
                    text: (approvalWindow.question.actions || []).join("\n")
                }
            }
            Label {
                Layout.fillWidth: true
                visible: text !== ""
                wrapMode: Text.Wrap
                textFormat: Text.PlainText
                maximumLineCount: 6
                elide: Text.ElideRight
                opacity: 0.8
                text: approvalWindow.question.reason ? qsTr("Reason: %1").arg(approvalWindow.question.reason) : ""
            }
            RowLayout {
                Layout.fillWidth: true
                Label {
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    font.pixelSize: 12
                    opacity: 0.6
                    text: qsTr("Without an answer nothing changes.")
                }
                Button {
                    flat: true
                    text: qsTr("Don't allow")
                    onClicked: claudeApproval.answer(approvalWindow.question.id, false)
                }
                Button {
                    highlighted: true
                    enabled: approvalWindow.ready
                    text: qsTr("Allow")
                    onClicked: claudeApproval.answer(approvalWindow.question.id, true)
                }
            }
        }
    }
}
