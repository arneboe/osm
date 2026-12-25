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
 * Frontend for the DSP. Knows nothing about a certain device, everything comes from its description and its state.
 */
Window {
    id: dspWindow

    // read once per change. Every access to the property of "dsp" itself copies everything
    property var settings: dsp.state
    property var device: dsp.description
    property var levels: dsp.levels

    property string kind: "out"
    property int channel: 0                 //!< counts from 0
    property alias page: tabs.currentIndex

    title: qsTr("DSP - Open Sound Meter")
    width: Math.min(980, Screen.desktopAvailableWidth - 20)
    height: Math.min(840, Screen.desktopAvailableHeight - 60)
    minimumWidth: 760
    minimumHeight: 480
    flags: Qt.Window
    // Independent of the main window, otherwise it would always stay in front of it. A binding has no effect, because Qt
    // sets the main window afterwards
    Component.onCompleted: transientParent = null

    function open() {
        if (visibility === Window.Minimized) {
            showNormal();
        } else {
            show();
        }
        raise();
        requestActivate();
    }
    function select(newKind, index) {
        kind = newKind;
        channel = index;
        tabs.currentIndex = 0;
    }
    //! "out1.eq3.gain" -> "out.eq.gain"
    function generic(path) {
        return path.replace(/^(in|out)\d+/, "$1").replace(/\.eq\d+/, ".eq");
    }
    function choiceName(name) {
        var names = {
            peak: qsTr("Peak"), lowShelf: qsTr("Low shelf"), highShelf: qsTr("High shelf"), lowPass: qsTr("Low pass"),
            highPass: qsTr("High pass"), allPass1: qsTr("Allpass 1"), allPass2: qsTr("Allpass 2")
        };
        return names[name] || name;
    }
    function valueText(value) {
        if (typeof value === "boolean") {
            return value ? qsTr("on") : qsTr("off");
        }
        if (typeof value === "number") {
            return String(Number(value.toFixed(2)));
        }
        return value === null || value === undefined ? "" : value.length === 0 ? qsTr("none") : Array.isArray(value) ? value.join("+") : choiceName(String(value));
    }

    Shortcut {
        sequence: "Esc"
        onActivated: dspWindow.close()
    }

    Page {
        anchors.fill: parent
        Material.theme: applicationAppearance.darkMode ? Material.Dark : Material.Light
        Material.accent: Material.Indigo

        header: Pane {
            padding: 0
            leftPadding: 14
            rightPadding: 10

            RowLayout {
                width: parent.width
                spacing: 10

                Rectangle {
                    width: 9
                    height: 9
                    radius: 4.5
                    color: dsp.connected ? "#4CAF50" : "#9E9E9E"
                }
                Label {
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                    text: dsp.statusText + (dsp.connected && dsp.activePreset > 0 ? "   " + qsTr("Preset %1 %2").arg(dsp.activePreset).arg(dsp.presets[dsp.activePreset - 1] || "") : "")
                }
                Switch {
                    text: qsTr("Claude may change the limiter")
                    checked: dsp.limiterUnlocked
                    onToggled: {
                        dsp.limiterUnlocked = checked;
                        checked = Qt.binding(function() { return dsp.limiterUnlocked; });
                    }
                }
            }
        }

        ColumnLayout {
            anchors.fill: parent
            spacing: 0

            Pane {
                Layout.fillWidth: true
                visible: dsp.error !== ""
                padding: 4
                leftPadding: 14
                Material.background: Material.color(Material.Red, Material.Shade700)
                Material.foreground: "white"
                RowLayout {
                    width: parent.width
                    Label { Layout.fillWidth: true; wrapMode: Text.Wrap; text: dsp.error }
                    Button { flat: true; text: qsTr("OK"); onClicked: dsp.clearError() }
                }
            }

            Pane {
                Layout.fillWidth: true
                visible: dsp.proposal.reason !== undefined
                padding: 4
                leftPadding: 14
                Material.background: Material.color(Material.Green, Material.Shade800)
                Material.foreground: "white"
                RowLayout {
                    width: parent.width
                    Label {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        textFormat: Text.PlainText
                        text: qsTr("Idea of Claude: %1").arg(dsp.proposal.reason || "") + "\n"
                              + (dsp.proposal.changes || []).map(function(change) {
                                  return dsp.label(change.value) + " " + dspWindow.valueText(change.from) + " → " + dspWindow.valueText(change.to);
                              }).join(",  ")
                    }
                    Button { flat: true; text: qsTr("Apply"); onClicked: dsp.applyProposal() }
                    Button { flat: true; text: qsTr("Dismiss"); onClicked: dsp.clearProposal() }
                }
            }

            RowLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 0

                ChannelList {
                    Layout.preferredWidth: 210
                    Layout.fillHeight: true
                }
                Rectangle {
                    Layout.fillHeight: true
                    width: 1
                    color: Material.foreground
                    opacity: 0.12
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: true

                    TabBar {
                        id: tabs
                        Layout.fillWidth: true
                        TabButton {
                            text: (dspWindow.kind === "in" ? qsTr("Input %1") : qsTr("Output %1")).arg(dspWindow.channel + 1)
                        }
                        TabButton { text: qsTr("Presets") }
                        TabButton { text: qsTr("Changes") }
                    }

                    StackLayout {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        Layout.margins: 14
                        currentIndex: tabs.currentIndex

                        Item {
                            Label {
                                anchors.centerIn: parent
                                visible: dspWindow.settings.outputs === undefined
                                text: dsp.statusText
                                opacity: 0.6
                            }
                            OutputPage {
                                anchors.fill: parent
                                visible: dspWindow.kind === "out" && dspWindow.settings.outputs !== undefined
                                number: dspWindow.kind === "out" ? dspWindow.channel + 1 : 1
                            }
                            InputPage {
                                anchors.fill: parent
                                visible: dspWindow.kind === "in" && dspWindow.settings.inputs !== undefined
                                number: dspWindow.kind === "in" ? dspWindow.channel + 1 : 1
                            }
                        }
                        PresetPage {}
                        HistoryPage {}
                    }
                }
            }
        }
    }
}
