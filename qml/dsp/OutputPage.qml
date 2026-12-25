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
 * Settings of an output. What the device does not have is not shown.
 */
Flickable {
    id: page

    property int number: 1
    property var channel: (dspWindow.settings.outputs || [])[number - 1] || ({})
    property string prefix: "out" + number
    property var speaker: dspSpeakers.outputs[number] || ({})

    clip: true
    contentHeight: content.height + 20
    ScrollBar.vertical: ScrollBar {}

    ColumnLayout {
        id: content
        width: page.width - 14
        spacing: 6

        CurveView {
            id: curve
            Layout.fillWidth: true
            Layout.preferredHeight: 250
            output: page.number
            bands: page.channel.eq || []
        }

        ChannelRow {
            Layout.fillWidth: true
            prefix: page.prefix
            channel: page.channel
            kind: "out"
            number: page.number
        }

        Flow {
            Layout.fillWidth: true
            spacing: 6

            Label { height: 34; verticalAlignment: Text.AlignVCenter; text: qsTr("Fed from") }
            Repeater {
                model: (dspWindow.settings.inputs || []).length

                Flag {
                    value: (page.channel.sources || []).indexOf(index + 1) >= 0
                    text: (index + 1) + " " + dspWindow.settings.inputs[index].name
                    onClicked: {
                        var sources = (page.channel.sources || []).filter(function(s) { return s !== index + 1; });
                        if (!value) {
                            sources.push(index + 1);
                        }
                        dsp.set(page.prefix + ".sources", sources.sort());
                    }
                }
            }
        }

        GridLayout {
            columns: 5
            columnSpacing: 10
            rowSpacing: 0

            Label { text: qsTr("Crossover"); font.bold: true; Layout.columnSpan: 3; topPadding: 8 }
            Label { text: qsTr("limit for Claude"); opacity: 0.6; Layout.columnSpan: 2; topPadding: 8 }

            Repeater {
                model: [
                    {key: "highPass", label: qsTr("High pass"), limit: "highPassMin", hint: qsTr("at least")},
                    {key: "lowPass",  label: qsTr("Low pass"),  limit: "lowPassMax",  hint: qsTr("at most")}
                ]

                RowLayout {
                    property var filter: page.channel[modelData.key] || ({})
                    Layout.columnSpan: 5
                    spacing: 10

                    Label { text: modelData.label; Layout.preferredWidth: 70 }
                    ChoiceField { path: page.prefix + "." + modelData.key + ".type"; value: filter.type || "" }
                    ValueField { path: page.prefix + "." + modelData.key + ".frequency"; value: filter.frequency || 0; enabled: filter.type !== "off" }
                    Label { text: modelData.hint; opacity: 0.6; leftPadding: 16 }
                    TextField {
                        property var limit: page.speaker[modelData.limit]
                        Layout.preferredWidth: 80
                        implicitHeight: 34
                        topPadding: 4
                        bottomPadding: 8
                        font.pixelSize: 13
                        selectByMouse: true
                        placeholderText: qsTr("unknown")
                        text: limit === undefined ? "" : limit
                        onEditingFinished: {
                            var number = parseFloat(text.replace(",", "."));
                            dspSpeakers.edit(page.number, modelData.limit, isNaN(number) ? text.trim() : number);
                            text = Qt.binding(function() { return limit === undefined ? "" : limit; });
                            focus = false;
                        }
                        ToolTip.visible: hovered
                        ToolTip.delay: 600
                        ToolTip.text: qsTr("Hz, or \"none\". While it is unknown, Claude asks before it changes this filter")
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            Label { text: qsTr("Speaker"); Layout.preferredWidth: 70 }
            Repeater {
                model: [{key: "speaker", hint: qsTr("model")}, {key: "source", hint: qsTr("where the limits are from")}]
                TextField {
                    Layout.fillWidth: true
                    implicitHeight: 34
                    topPadding: 4
                    bottomPadding: 8
                    font.pixelSize: 13
                    selectByMouse: true
                    placeholderText: modelData.hint
                    text: page.speaker[modelData.key] || ""
                    onEditingFinished: {
                        dspSpeakers.edit(page.number, modelData.key, text.trim());
                        text = Qt.binding(function() { return page.speaker[modelData.key] || ""; });
                        focus = false;
                    }
                }
            }
        }

        RowLayout {
            visible: page.channel.eq !== undefined
            Layout.topMargin: 8
            Label { text: qsTr("EQ"); font.bold: true }
            Flag {
                visible: page.channel.eqBypass !== undefined
                text: qsTr("all off")
                path: page.prefix + ".eqBypass"
                value: page.channel.eqBypass === true
            }
            Item { width: 10 }
            Button {
                flat: true
                implicitHeight: 34
                font.capitalization: Font.MixedCase
                text: qsTr("Show in the charts")
                onClicked: dsp.addTrace(page.number)
                ToolTip.visible: hovered
                ToolTip.delay: 600
                ToolTip.text: qsTr("Adds the calculated curve to the list of traces. It follows later changes")
            }
        }

        Repeater {
            model: (page.channel.eq || []).length

            RowLayout {
                id: row
                property var band: page.channel.eq ? page.channel.eq[index] || ({}) : ({})
                property string path: page.prefix + ".eq" + (index + 1)
                property bool hasGain: ["peak", "lowShelf", "highShelf"].indexOf(band.type) >= 0
                spacing: 10
                opacity: band.bypass || page.channel.eqBypass ? 0.5 : 1

                Label {
                    text: index + 1
                    Layout.preferredWidth: 20
                    horizontalAlignment: Text.AlignRight
                    font.bold: curve.selected === index
                    MouseArea { anchors.fill: parent; onClicked: curve.selected = index }
                }
                ChoiceField { path: row.path + ".type"; value: row.band.type || "" }
                ValueField { path: row.path + ".frequency"; value: row.band.frequency || 0; onActiveFocusChanged: if (activeFocus) curve.selected = index }
                ValueField { path: row.path + ".gain"; value: row.band.gain || 0; enabled: row.hasGain; onActiveFocusChanged: if (activeFocus) curve.selected = index }
                Label { text: "Q"; opacity: 0.6 }
                ValueField { path: row.path + ".q"; value: row.band.q || 0; decimals: 2; Layout.preferredWidth: 60; onActiveFocusChanged: if (activeFocus) curve.selected = index }
                Flag { text: qsTr("off"); path: row.path + ".bypass"; value: row.band.bypass === true }
            }
        }

        ColumnLayout {
            id: limiter
            property var values: page.channel.limiter || ({})
            visible: page.channel.limiter !== undefined
            Layout.topMargin: 8
            spacing: 0

            RowLayout {
                Label { text: qsTr("Limiter"); font.bold: true }
                Label { text: dsp.limiterUnlocked ? qsTr("Claude may change it") : qsTr("locked for Claude"); opacity: 0.6 }
            }
            Flow {
                Layout.fillWidth: true
                spacing: 12
                Repeater {
                    model: ["threshold", "knee", "attack", "release"]
                    Row {
                        visible: limiter.values[modelData] !== undefined
                        spacing: 6
                        Label { text: dspWindow.choiceName(modelData); height: 34; verticalAlignment: Text.AlignVCenter }
                        ValueField { width: 84; path: page.prefix + ".limiter." + modelData; value: limiter.values[modelData] || 0; decimals: modelData === "threshold" ? 1 : 0 }
                    }
                }
                Row {
                    visible: limiter.values.ratio !== undefined
                    spacing: 6
                    Label { text: qsTr("ratio"); height: 34; verticalAlignment: Text.AlignVCenter }
                    ChoiceField { width: 100; path: page.prefix + ".limiter.ratio"; value: limiter.values.ratio || "" }
                }
            }
        }
    }
}
