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
 * All channels with level, gain and mute. Click one to see its settings.
 */
Flickable {
    id: list
    clip: true
    contentHeight: column.height
    ScrollBar.vertical: ScrollBar {}

    Column {
        id: column
        width: list.width

        Repeater {
            model: [
                {title: qsTr("Inputs"),  kind: "in",  list: "inputs"},
                {title: qsTr("Outputs"), kind: "out", list: "outputs"}
            ]

            Column {
                id: group
                property string kind: modelData.kind
                property string name: modelData.list
                width: column.width

                Label {
                    leftPadding: 12
                    topPadding: 12
                    bottomPadding: 4
                    text: modelData.title
                    font.bold: true
                }

                Repeater {
                    model: (dspWindow.settings[group.name] || []).length

                    ItemDelegate {
                        id: row
                        property var channel: dspWindow.settings[group.name][index] || {}
                        property string prefix: group.kind + (index + 1)
                        property var level: (dspWindow.levels[group.name] || [])[index]
                        property bool limiting: group.kind === "out" && (dspWindow.levels.limiting || [])[index] === true

                        width: group.width
                        height: 54
                        highlighted: dspWindow.kind === group.kind && dspWindow.channel === index
                        onClicked: dspWindow.select(group.kind, index)

                        contentItem: RowLayout {
                            spacing: 8

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 5

                                RowLayout {
                                    Layout.fillWidth: true

                                    Label {
                                        Layout.fillWidth: true
                                        elide: Text.ElideRight
                                        text: (index + 1) + "  " + (row.channel.name || "") + (row.channel.link && row.channel.link !== index + 1 ? "  =" + row.channel.link : "")
                                        opacity: row.channel.mute ? 0.4 : 1
                                    }
                                    Label {
                                        visible: row.limiting
                                        text: qsTr("LIM")
                                        font.pixelSize: 10
                                        color: Material.color(Material.Red)
                                    }
                                    Label {
                                        text: row.level === undefined || row.level === null || isNaN(row.level) ? "–" : Number(row.level).toFixed(0)
                                        opacity: 0.6
                                        font.pixelSize: 12
                                    }
                                }

                                Meter {
                                    Layout.fillWidth: true
                                    level: row.level
                                }
                            }

                            Flag {
                                text: qsTr("M")
                                path: row.prefix + ".mute"
                                value: row.channel.mute === true
                                activeColor: Material.color(Material.Red)
                                ToolTip.visible: hovered
                                ToolTip.delay: 600
                                ToolTip.text: qsTr("Mute")
                            }
                        }
                    }
                }
            }
        }

        Label {
            visible: dspWindow.levels.clip === true
            leftPadding: 12
            text: qsTr("An input is clipping")
            color: Material.color(Material.Red)
        }
    }
}
