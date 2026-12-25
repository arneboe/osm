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
 * Presets inside the DSP, backups on this computer, device.
 */
RowLayout {
    id: page
    spacing: 20

    ColumnLayout {
        Layout.fillWidth: true
        Layout.preferredWidth: 1

        Label { text: qsTr("Presets in the DSP"); font.bold: true }
        TextField {
            id: presetName
            Layout.fillWidth: true
            selectByMouse: true
            maximumLength: dspWindow.device.presetName || 14
            placeholderText: qsTr("Name for storing")
        }
        ListView {
            id: presets
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            model: dsp.presets
            ScrollBar.vertical: ScrollBar {}

            delegate: RowLayout {
                width: presets.width - 14
                height: 36
                spacing: 2

                Label {
                    Layout.preferredWidth: 24
                    horizontalAlignment: Text.AlignRight
                    text: index + 1
                    opacity: 0.6
                }
                Label {
                    Layout.fillWidth: true
                    leftPadding: 6
                    elide: Text.ElideRight
                    text: modelData || qsTr("free")
                    opacity: modelData ? 1 : 0.4
                    font.bold: dsp.activePreset === index + 1
                }
                Button {
                    flat: true
                    implicitHeight: 34
                    font.capitalization: Font.MixedCase
                    visible: modelData !== ""
                    highlighted: dsp.resultPreset === index + 1
                    text: qsTr("for Claude")
                    onClicked: dsp.resultPreset = dsp.resultPreset === index + 1 ? 0 : index + 1
                    ToolTip.visible: hovered
                    ToolTip.delay: 600
                    ToolTip.text: qsTr("Claude may overwrite this preset. Otherwise it only uses free ones")
                }
                Button {
                    flat: true
                    implicitHeight: 34
                    font.capitalization: Font.MixedCase
                    visible: modelData !== ""
                    text: qsTr("Recall")
                    onClicked: dsp.recallPreset(index + 1)
                }
                Button {
                    flat: true
                    implicitHeight: 34
                    font.capitalization: Font.MixedCase
                    enabled: presetName.text.trim() !== "" || modelData !== ""
                    text: modelData === "" ? qsTr("Store") : qsTr("Hold to store")
                    onClicked: {
                        if (modelData === "") {
                            dsp.storePreset(index + 1, presetName.text.trim());
                        }
                    }
                    onPressAndHold: {
                        if (modelData !== "") {
                            dsp.storePreset(index + 1, presetName.text.trim() || modelData);
                        }
                    }
                    ToolTip.visible: hovered
                    ToolTip.delay: 600
                    ToolTip.text: modelData === "" ? qsTr("Saves the current settings here") : qsTr("Replaces the old content. Only for presets which OSM has stored or recalled before, it can save a backup of them")
                }
            }
        }
    }

    ColumnLayout {
        Layout.fillWidth: true
        Layout.preferredWidth: 1

        Label { text: qsTr("Device"); font.bold: true }
        ComboBox {
            id: deviceBox
            function current() {
                return dsp.deviceTypes.findIndex(function(type) { return type.id === dsp.deviceType; });
            }
            Layout.fillWidth: true
            textRole: "name"
            model: dsp.deviceTypes
            currentIndex: { dsp.connected; return current(); }
            onActivated: dsp.deviceType = dsp.deviceTypes[index].id
        }
        RowLayout {
            visible: dspWindow.settings.testTone !== undefined
            Label { text: qsTr("Test tone of the DSP") }
            ChoiceField { path: "testTone.signal"; value: (dspWindow.settings.testTone || {}).signal || "" }
            ValueField { path: "testTone.frequency"; value: (dspWindow.settings.testTone || {}).frequency || 0; visible: (dspWindow.settings.testTone || {}).signal === "sine" }
        }

        RowLayout {
            Layout.fillWidth: true
            Layout.topMargin: 10
            Label { Layout.fillWidth: true; text: qsTr("Backups on this computer"); font.bold: true }
            Button { flat: true; implicitHeight: 34; font.capitalization: Font.MixedCase; text: qsTr("Back up now"); enabled: dsp.connected; onClicked: dsp.backUp() }
            Button { flat: true; implicitHeight: 34; font.capitalization: Font.MixedCase; text: qsTr("Folder"); onClicked: dsp.openBackupFolder() }
        }
        ListView {
            id: backups
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            model: dsp.backups
            ScrollBar.vertical: ScrollBar {}

            delegate: RowLayout {
                width: backups.width - 14
                height: 36
                Label {
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                    // 2026-12-25_18-30-05-123 start.json
                    text: modelData.substr(0, 10) + "  " + modelData.substr(11, 5).replace("-", ":") + "  " + modelData.substring(24, modelData.length - 5)
                }
                Button { flat: true; implicitHeight: 34; font.capitalization: Font.MixedCase; text: qsTr("Restore"); enabled: dsp.connected; onClicked: dsp.restore(modelData) }
            }
        }
    }
}
