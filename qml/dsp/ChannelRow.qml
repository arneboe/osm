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
 * What inputs and outputs have in common.
 */
Flow {
    id: row

    property string prefix
    property string kind
    property int number
    property var channel

    spacing: 10

    Row {
        spacing: 6
        Label { text: qsTr("Name"); height: 34; verticalAlignment: Text.AlignVCenter }
        TextField {
            width: 100
            implicitHeight: 34
            topPadding: 4
            bottomPadding: 8
            font.pixelSize: 13
            selectByMouse: true
            maximumLength: dspWindow.device.channelName || 8
            text: row.channel.name || ""
            onEditingFinished: {
                if (text !== row.channel.name) {
                    dsp.set(row.prefix + ".name", text);
                }
                text = Qt.binding(function() { return row.channel.name || ""; });
                focus = false;
            }
        }
    }
    Row {
        spacing: 6
        Label { text: qsTr("Gain"); height: 34; verticalAlignment: Text.AlignVCenter }
        ValueField { width: 78; path: row.prefix + ".gain"; value: row.channel.gain || 0 }
    }
    Row {
        visible: row.channel.delay !== undefined
        spacing: 6
        Label { text: qsTr("Delay"); height: 34; verticalAlignment: Text.AlignVCenter }
        ValueField { width: 84; path: row.prefix + ".delay"; value: row.channel.delay || 0; decimals: 2 }
        // at 20 °C
        ValueField { width: 78; path: row.prefix + ".delay"; value: row.channel.delay || 0; decimals: 2; factor: 0.3434; unit: "m" }
    }
    Flag { text: qsTr("Invert"); path: row.prefix + ".invert"; value: row.channel.invert === true }
    Flag { text: qsTr("Mute"); path: row.prefix + ".mute"; value: row.channel.mute === true; activeColor: Material.color(Material.Red) }
    Row {
        visible: row.channel.link !== undefined && row.number > 1
        spacing: 6
        Label { text: qsTr("Linked with"); height: 34; verticalAlignment: Text.AlignVCenter }
        ComboBox {
            // only the first channel of a group can be chosen
            property var leaders: {
                var list = [row.number];
                var channels = dspWindow.settings[row.kind + "puts"] || [];
                for (var i = 1; i < row.number; i++) {
                    if (channels[i - 1] && channels[i - 1].link === i) {
                        list.push(i);
                    }
                }
                return list;
            }
            function current() { return leaders.indexOf(row.channel.link); }
            width: 90
            implicitHeight: 34
            flat: true
            font.pixelSize: 13
            model: leaders.map(function(n) { return n === row.number ? qsTr("none") : n; })
            currentIndex: current()
            onActivated: {
                dsp.set(row.prefix + ".link", leaders[index]);
                currentIndex = Qt.binding(current);
            }
        }
    }
}
