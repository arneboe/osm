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
import Claude 1.0

/**
 * Chat with Claude beside the charts, so that it is also there in fullscreen.
 */
Pane {
    id: panel

    property int maximumWidth: 600
    //! width which is not available for the charts
    readonly property int space: visible ? width : 0

    //! a dialog is open above the panel
    property bool covered: false
    //! the chat is open in VS Code and shown by its live page
    readonly property bool live: claudeChat.liveUrl.length > 0 && page.error.length === 0

    function takeFocus() {
        if (live) {
            page.focusPage();
        } else {
            input.forceActiveFocus();
        }
    }

    visible: claudeChat.visible
    width: Math.max(260, Math.min(claudeChat.width, maximumWidth))
    padding: 10
    Material.elevation: 2

    function submit() {
        // from the last line on, even if the user was reading further up
        messages.follow = true;
        claudeChat.send(input.text);
        input.clear();
    }

    onVisibleChanged: if (visible) takeFocus();
    onLiveChanged: if (visible) takeFocus();
    Component.onCompleted: if (visible) takeFocus();

    Connections {
        target: claudeChat
        function onRefused(text) {
            input.text = text + (input.text ? "\n" + input.text : "");
        }
    }

    ColumnLayout {
        anchors.fill: parent
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            spacing: 0

            ComboBox {
                id: chooser
                Layout.fillWidth: true
                flat: true
                font.pixelSize: 13
                textRole: "title"
                valueRole: "id"
                model: [{id: "", title: qsTr("New chat")}].concat(claudeChat.chats)
                currentIndex: Math.max(0, model.findIndex(function(chat) { return chat.id === claudeChat.chatId; }))
                onActivated: {
                    claudeChat.choose(currentValue);
                    // stays with the chat that is really open
                    currentIndex = Qt.binding(function() {
                        return Math.max(0, model.findIndex(function(chat) { return chat.id === claudeChat.chatId; }));
                    });
                }
                popup.onAboutToShow: claudeChat.refreshChats()
            }

            ToolButton {
                visible: panel.live
                text: "\u21BB"
                onClicked: page.reload()
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Load the chat again")
            }

            ToolButton {
                text: "\u2715"
                onClicked: claudeChat.visible = false
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Hide the chat (Ctrl+J)")
            }
        }

        WebPage {
            id: page
            // up to the edges, the page has its own margins
            Layout.leftMargin: -panel.leftPadding + 6
            Layout.rightMargin: -panel.rightPadding
            Layout.bottomMargin: -panel.bottomPadding
            Layout.fillWidth: true
            Layout.fillHeight: true
            url: claudeChat.liveUrl
            visible: panel.live && !panel.covered && !chooser.popup.visible
            onTogglePressed: claudeChat.visible = false
        }

        Item {
            // keeps the place while the page is hidden
            Layout.fillWidth: true
            Layout.fillHeight: true
            visible: panel.live && !page.visible
        }

        Label {
            Layout.fillWidth: true
            visible: page.error.length > 0
            text: page.error
            wrapMode: Text.Wrap
            color: Material.color(Material.Red)
        }

        Flickable {
            id: messages
            visible: !panel.live

            //! the last message stays visible, unless the user has scrolled up
            property bool follow: true

            function toEnd() {
                if (follow) {
                    contentY = Math.max(0, contentHeight - height);
                }
            }

            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentHeight: list.height
            boundsBehavior: Flickable.StopAtBounds
            onContentHeightChanged: toEnd()
            onHeightChanged: toEnd()
            onMovementEnded: follow = contentY > contentHeight - height - 20
            ScrollBar.vertical: ScrollBar {
                onPressedChanged: if (!pressed) messages.follow = messages.contentY > messages.contentHeight - messages.height - 20
            }

            Column {
                id: list
                width: messages.width - 12
                spacing: 8

                Repeater {
                    model: claudeChat.items

                    delegate: Rectangle {
                        id: message

                        readonly property bool isUser: model.role === "user"
                        readonly property bool isTool: model.role === "tool"
                        readonly property var steps: isTool ? model.text.split("\n") : []
                        property bool expanded: false

                        width: list.width
                        height: content.height + (isUser ? 14 : 0)
                        radius: 6
                        color: isUser ? (applicationAppearance.darkMode ? "#33FFFFFF" : "#14000000") : "transparent"

                        TextEdit {
                            id: content
                            x: message.isUser ? 8 : 0
                            y: message.isUser ? 7 : 0
                            width: parent.width - 2 * x
                            readOnly: true
                            // native text is only sharp at whole pixels, which scrolling does not keep
                            renderType: Text.QtRendering
                            selectByMouse: !message.isTool
                            selectionColor: Material.accent
                            wrapMode: TextEdit.Wrap
                            font.pixelSize: message.isTool ? 11 : 13
                            textFormat: model.role === "claude" ? TextEdit.RichText : TextEdit.PlainText
                            opacity: message.isTool || model.role === "note" ? 0.6 : 1
                            color: model.role === "error" ? Material.color(Material.Red) : panel.Material.foreground
                            text: {
                                if (model.role === "claude") {
                                    return claudeChat.formatted(model.text, font,
                                        applicationAppearance.darkMode ? "#90CAF9" : "#1565C0");
                                }
                                if (!message.isTool || message.expanded || message.steps.length < 2) {
                                    return model.text;
                                }
                                return message.steps[message.steps.length - 1]
                                    + qsTr("  (+%1)").arg(message.steps.length - 1);
                            }
                            // Ctrl+C is also a shortcut of the measurement settings
                            Keys.onShortcutOverride: event.accepted = event.matches(StandardKey.Copy)
                            // only web pages; there is no program here that could show a file
                            onLinkActivated: if (/^https?:/.test(link)) Qt.openUrlExternally(link)
                        }

                        MouseArea {
                            anchors.fill: parent
                            enabled: message.steps.length > 1
                            visible: enabled
                            cursorShape: Qt.PointingHandCursor
                            onClicked: message.expanded = !message.expanded
                        }
                    }
                }
            }

            Label {
                width: messages.width
                visible: list.height === 0
                wrapMode: Text.Wrap
                renderType: Text.QtRendering
                opacity: 0.6
                text: qsTr("Write to Claude below. Enter sends, Shift+Enter starts a new line.")
            }
        }

        // a question of Claude
        Pane {
            id: card

            property var question: claudeChat.question
            property var picked: ({})

            function pick(title, option, several) {
                var next = Object.assign({}, picked);
                var options = next[title] || [];
                if (options.indexOf(option) >= 0) {
                    options = options.filter(function(other) { return other !== option; });
                } else {
                    options = several ? options.concat(option) : [option];
                }
                next[title] = options;
                picked = next;
            }

            onQuestionChanged: picked = {}
            // the clicked button is gone, writing goes on
            onVisibleChanged: if (!visible && panel.visible) input.forceActiveFocus();
            visible: !panel.live && question.id !== undefined
            Layout.fillWidth: true
            Layout.maximumHeight: panel.height / 2
            padding: 10
            Material.elevation: 4

            ColumnLayout {
                anchors.fill: parent
                spacing: 6

                Label {
                    Layout.fillWidth: true
                    visible: text.length > 0
                    text: card.question.title || ""
                    textFormat: Text.PlainText
                    wrapMode: Text.Wrap
                    font.bold: true
                }

                ScrollView {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.preferredHeight: details.height
                    clip: true
                    contentWidth: availableWidth

                    Column {
                        id: details
                        width: card.availableWidth - 10
                        spacing: 6

                        Label {
                            width: parent.width
                            visible: text.length > 0
                            renderType: Text.QtRendering
                            text: card.question.detail || ""
                            textFormat: Text.PlainText
                            wrapMode: Text.WrapAnywhere
                            font.family: "Consolas"
                            font.pixelSize: 12
                        }

                        Repeater {
                            model: card.question.questions || []

                            Column {
                                id: single
                                property var entry: modelData
                                width: details.width
                                spacing: 2

                                Label {
                                    width: parent.width
                                    renderType: Text.QtRendering
                                    text: single.entry.question
                                    textFormat: Text.PlainText
                                    wrapMode: Text.Wrap
                                    font.bold: true
                                }

                                Repeater {
                                    model: single.entry.options

                                    CheckDelegate {
                                        id: option
                                        width: single.width
                                        padding: 4
                                        text: modelData.label // without it the box is in the middle
                                        checked: (card.picked[single.entry.question] || []).indexOf(modelData.label) >= 0
                                        onClicked: {
                                            card.pick(single.entry.question, modelData.label, single.entry.multiSelect === true);
                                            checked = Qt.binding(function() {
                                                return (card.picked[single.entry.question] || []).indexOf(modelData.label) >= 0;
                                            });
                                        }
                                        contentItem: Label {
                                            rightPadding: option.indicator.width + 6
                                            renderType: Text.QtRendering
                                            text: modelData.label + (modelData.description ? "\n" + modelData.description : "")
                                            textFormat: Text.PlainText
                                            wrapMode: Text.Wrap
                                            font.pixelSize: 13
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true

                    readonly property bool isChoice: (card.question.questions || []).length > 0

                    Button {
                        visible: parent.isChoice
                        text: qsTr("Answer")
                        highlighted: true
                        enabled: (card.question.questions || []).every(function(entry) {
                            return (card.picked[entry.question] || []).length > 0;
                        })
                        onClicked: {
                            var answers = {};
                            for (var title in card.picked) {
                                answers[title] = card.picked[title].join(", ");
                            }
                            claudeChat.answer(true, false, answers);
                        }
                    }
                    Button {
                        visible: !parent.isChoice
                        text: qsTr("Allow")
                        highlighted: true
                        onClicked: claudeChat.answer(true)
                    }
                    Button {
                        visible: !parent.isChoice && card.question.always === true
                        text: qsTr("Always")
                        flat: true
                        onClicked: claudeChat.answer(true, true)
                    }
                    Item {
                        Layout.fillWidth: true
                    }
                    Button {
                        text: parent.isChoice ? qsTr("Skip") : qsTr("Deny")
                        flat: true
                        onClicked: claudeChat.answer(false)
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: !panel.live && claudeChat.busy

            BusyIndicator {
                Layout.preferredWidth: 24
                Layout.preferredHeight: 24
                padding: 2
                running: visible
            }

            Label {
                Layout.fillWidth: true
                text: claudeChat.question.id !== undefined ? qsTr("Waiting for your answer") : claudeChat.statusText
                wrapMode: Text.Wrap
                opacity: 0.6
            }

            Button {
                text: qsTr("Stop")
                flat: true
                onClicked: claudeChat.stop()
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Claude stops working (Esc). The noise has its own STOP button.")
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: !panel.live

            ScrollView {
                Layout.fillWidth: true
                Layout.maximumHeight: 160

                TextArea {
                    id: input
                    font.pixelSize: 13
                    placeholderText: qsTr("Message to Claude")
                    wrapMode: TextArea.Wrap
                    selectByMouse: true
                    textFormat: TextEdit.PlainText
                    Keys.onPressed: {
                        if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && !(event.modifiers & Qt.ShiftModifier)) {
                            event.accepted = true;
                            panel.submit();
                        } else if (event.key === Qt.Key_Escape && claudeChat.busy) {
                            event.accepted = true;
                            claudeChat.stop();
                        }
                    }
                }
            }

            Button {
                Layout.alignment: Qt.AlignBottom
                text: qsTr("Send")
                flat: true
                highlighted: true
                enabled: input.text.trim().length > 0
                onClicked: panel.submit()
            }
        }
    }

    MouseArea {
        // changes the width
        x: -panel.leftPadding
        width: 6
        height: panel.height
        y: -panel.topPadding
        cursorShape: Qt.SizeHorCursor
        onPositionChanged: claudeChat.width = Math.round(panel.width - (mouse.x - width / 2))
    }
}
