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
 * A number of the DSP: type it, or use the mouse wheel or the arrow keys. Range and unit come from the driver.
 */
TextField {
    id: field

    //! as in the state of the DSP: "out1.gain"
    property string path
    property real value
    //! shown number = value * factor
    property real factor: 1
    property int decimals: 1
    property var range: dspWindow.device.ranges ? dspWindow.device.ranges[dspWindow.generic(path)] : undefined
    property string unit: range ? range.unit : ""
    //! step of wheel and keys. Frequencies and similar values change by a factor instead
    property real step: range ? Math.max(range.step, 0.1) : 1
    property bool logarithmic: unit === "Hz"

    function send(number) {
        if (range) {
            number = Math.min(range.max, Math.max(range.min, number));
        }
        dsp.set(path, number);
    }
    function nudge(direction) {
        send(logarithmic ? value * Math.pow(2, direction / 24) : value + direction * step);
    }
    function show() {
        text = Number(value * factor).toFixed(unit === "Hz" ? (value < 100 ? 1 : 0) : decimals);
    }

    Layout.preferredWidth: 78
    implicitHeight: 34
    topPadding: 4
    bottomPadding: 8
    rightPadding: suffix.width + 4
    horizontalAlignment: Text.AlignRight
    selectByMouse: true
    font.pixelSize: 13

    onValueChanged: {
        if (!activeFocus) {
            show();
        }
    }
    onActiveFocusChanged: {
        if (activeFocus) {
            selectAll();
        } else {
            show();
        }
    }
    onEditingFinished: {
        var number = parseFloat(text.replace(",", "."));
        if (!isNaN(number) && Math.abs(number - value * factor) > 1e-6 && text !== Number(value * factor).toFixed(unit === "Hz" ? (value < 100 ? 1 : 0) : decimals)) {
            send(number / factor);
        }
        focus = false;
    }
    Component.onCompleted: show()
    Keys.onEscapePressed: focus = false
    Keys.onUpPressed: { nudge(1); Qt.callLater(show); }
    Keys.onDownPressed: { nudge(-1); Qt.callLater(show); }

    Label {
        id: suffix
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        anchors.verticalCenterOffset: -2
        text: field.unit
        opacity: 0.6
        font.pixelSize: 12
    }

    WheelHandler {
        // only for a field which was clicked, otherwise scrolling the page would change values
        enabled: field.activeFocus
        onWheel: {
            field.nudge(event.angleDelta.y > 0 ? 1 : -1);
            Qt.callLater(field.show);
        }
    }
}
