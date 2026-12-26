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
import QtQuick 2.13
import QtQuick.Controls 2.13
import QtQuick.Layouts 1.12
import QtQuick.Dialogs 1.2
import QtQuick.Controls.Material 2.13

import SourceModel 1.0
import OpenSoundMeter 1.0
import "qrc:/elements"

Item {
    property var dataObject
    property var dataObjectData : dataObject.data

    ColumnLayout {
        spacing: 0
        anchors.fill: parent

        RowLayout {

            DropDown {
                model: ["Summation", "Subtract", "Average", "Min", "Max", "Diff", "Apply", "Spread"]
                currentIndex: dataObjectData.operation
                onCurrentIndexChanged: {
                    dataObjectData.operation = currentIndex;
                    if (dataObjectData.operation === UnionSource.Apply) {
                        dataObjectData.type = UnionSource.Vector;
                    }
                }
                Layout.preferredWidth: 150

                ToolTip.visible: hovered
                ToolTip.text: qsTr("Math operation")
            }

            DropDown {
                model: ["Vector", "Polar", "dB", "Power"]
                currentIndex: dataObjectData.type
                onCurrentIndexChanged: dataObjectData.type = currentIndex;
                enabled: dataObjectData.operation !== UnionSource.Apply && dataObjectData.operation !== UnionSource.Spread

                ToolTip.visible: hovered
                ToolTip.text: qsTr("Complex numbers behaviour")
            }

            CheckBox {
                text: qsTr("match levels")
                visible: [UnionSource.Avg, UnionSource.Min, UnionSource.Max].indexOf(dataObjectData.operation) >= 0
                         && dataObjectData.type >= 2 // dB or Power. QML does not know enum values in lower case
                checked: dataObjectData.matchLevels
                onToggled: dataObjectData.matchLevels = checked

                ToolTip.visible: hovered
                ToolTip.text: qsTr("Brings all sources to the level of the first one between 300 Hz and 3 kHz, for mic positions at different distances")
            }

            DropDown {
                id: count
                model: [2, 3, 4, 5, 6, 7, 8, 9, 10]
                currentIndex: dataObjectData.count - 2
                onCurrentIndexChanged: dataObjectData.count = currentIndex + 2;
                displayText: currentIndex + 2

                ToolTip.visible: hovered
                ToolTip.text: qsTr("count")
            }

            Label {
                text: qsTr("Sources must have the same transform mode")
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.WordWrap
            }

            ColorPicker {
                id: colorPicker
                Layout.preferredWidth: 25
                Layout.preferredHeight: 25
                Layout.margins: 0

                onColorChanged: {
                    dataObjectData.color = color
                }

                Component.onCompleted: {
                    color = dataObjectData.color
                }
                ToolTip.visible: hovered
                ToolTip.text: qsTr("series color")
            }

            NameField {
                id:titleField
                target: dataObject
                implicitWidth: 120
                Layout.alignment: Qt.AlignVCenter
                onTextEdited: dataObjectData.autoName = false;
            }

            Button {
                text: qsTr("Store");
                onClicked: {
                    var stored = dataObjectData.store();
                    stored.data.active = true;
                    sourceList.appendItem(stored, true);
                }
                ToolTip.visible: hovered
                ToolTip.text: qsTr("store current measurement")
            }
        }

        RowLayout {

            Repeater {
                id: repeater
                model: count.currentValue

                DropDown {
                    model: SourceModel {
                        id: sourceModel
                        addNone: (modelData > 1 ? true : false)
                        filter: dataObjectData.uuid
                        unrollGroups: true
                        noneTitle: "None"
                        list: sourceList
                    }
                    currentIndex: { model.indexOf(dataObjectData.getSourceId(index)) }
                    property int prevIndex: currentIndex
                    textRole: "title"
                    valueRole: "source"
                    Layout.fillWidth: true
                    onCurrentIndexChanged: {
                        if (!dataObjectData.setSource(index, model.getShared(currentIndex))) {
                            currentIndex = prevIndex;
                            return;
                        }
                        prevIndex = currentIndex;
                    }
                }
            }
        }
    }
}
