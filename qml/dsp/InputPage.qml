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

ColumnLayout {
    id: page

    property int number: 1
    property var channel: (dspWindow.settings.inputs || [])[number - 1] || ({})
    property string prefix: "in" + number

    spacing: 6

    ChannelRow {
        Layout.fillWidth: true
        prefix: page.prefix
        channel: page.channel
        kind: "in"
        number: page.number
    }

    Label {
        visible: page.channel.gate !== undefined
        text: qsTr("Gate")
        font.bold: true
        topPadding: 8
    }
    Flow {
        Layout.fillWidth: true
        visible: page.channel.gate !== undefined
        spacing: 12
        Repeater {
            model: ["threshold", "attack", "hold", "release"]
            Row {
                spacing: 6
                Label { text: dspWindow.choiceName(modelData); height: 34; verticalAlignment: Text.AlignVCenter }
                ValueField { width: 88; path: page.prefix + ".gate." + modelData; value: (page.channel.gate || {})[modelData] || 0; decimals: modelData === "threshold" ? 1 : 0 }
            }
        }
    }
    Item { Layout.fillHeight: true }
}
