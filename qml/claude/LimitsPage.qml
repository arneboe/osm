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

import "../elements"

/**
 * Limits for noise started by Claude, stored in the project.
 */
Flickable {
    id: page
    clip: true
    contentHeight: content.height
    ScrollBar.vertical: ScrollBar {}

    ColumnLayout {
        id: content
        width: page.width - 12
        spacing: 10

        Label {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            text: qsTr("For noise started by Claude. It has to ask before it goes beyond a limit or changes one. Your own use of the generator is not limited. Saved in the project file.")
        }

        GridLayout {
            Layout.fillWidth: true
            columns: 2
            columnSpacing: 20
            rowSpacing: 0

            Repeater {
                model: [
                    {name: "ceiling",     label: qsTr("Highest generator level"),      units: " dBFS",  min: -90, max: 0,    step: 1},
                    {name: "startLevel",  label: qsTr("Fade-in starts at"),            units: " dBFS",  min: -90, max: 0,    step: 1},
                    {name: "fadeRate",    label: qsTr("Fade-in speed"),                units: " dB/s",  min: 1,   max: 40,   step: 1},
                    {name: "maxDuration", label: qsTr("Longest noise per start"),      units: " s",     min: 5,   max: 3600, step: 5},
                    {name: "maxLevel",    label: qsTr("Highest level at the mic"),     units: " dB(A)", min: 40,  max: 130,  step: 1}
                ]

                RowLayout {
                    Layout.columnSpan: 2
                    Layout.fillWidth: true

                    Label {
                        Layout.fillWidth: true
                        text: modelData.label
                    }

                    FloatSpinBox {
                        id: spinBox
                        implicitWidth: 190
                        decimals: 0
                        from: modelData.min
                        to: modelData.max
                        step: modelData.step
                        units: modelData.units

                        // FloatSpinBox changes its value while it is created, this must not reach the limits
                        property bool ready: false
                        Component.onCompleted: {
                            value = claudeLimits[modelData.name];
                            ready = true;
                        }
                        onValueChanged: {
                            if (ready) {
                                claudeLimits[modelData.name] = value;
                            }
                        }

                        Connections {
                            target: claudeLimits
                            function onChanged() {
                                spinBox.value = claudeLimits[modelData.name];
                            }
                        }
                    }
                }
            }
        }

        Label {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            opacity: 0.6
            text: qsTr("The level at the mic is not checked yet. It needs a level-calibrated mic.")
        }

        Label {
            text: qsTr("Allowed signals")
            font.bold: true
        }

        Flow {
            Layout.fillWidth: true

            Repeater {
                model: generatorModel.types

                CheckBox {
                    text: modelData
                    checked: claudeLimits.allowedTypes.indexOf(modelData) >= 0
                    onToggled: {
                        var types = [];
                        for (var i = 0; i < claudeLimits.allowedTypes.length; i++) {
                            if (claudeLimits.allowedTypes[i] !== modelData) {
                                types.push(claudeLimits.allowedTypes[i]);
                            }
                        }
                        if (checked) {
                            types.push(modelData);
                        }
                        claudeLimits.allowedTypes = types;
                        checked = Qt.binding(function() { return claudeLimits.allowedTypes.indexOf(modelData) >= 0; });
                    }
                }
            }
        }

        Button {
            text: qsTr("Default limits")
            flat: true
            onClicked: claudeLimits.reset()
        }
    }
}
