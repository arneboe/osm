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
 * Calculated curve of an output. The points are the EQ bands: drag them, the wheel changes Q, a double click
 * turns the band off and on.
 */
Item {
    id: view

    property int output: 1                  //!< counts from 1
    property var bands: []
    property int selected: -1
    readonly property real highest: 18
    readonly property real lowest: -30
    readonly property int points: 240
    readonly property color line: Material.accent
    readonly property color grid: Material.foreground

    function f2x(f) { return Math.log(f / 20) / Math.log(1000) * width; }
    function x2f(x) { return 20 * Math.pow(1000, x / width); }
    function v2y(v) { return (highest - v) / (highest - lowest) * height; }
    function y2v(y) { return highest - y / height * (highest - lowest); }

    Connections {
        target: dsp
        function onStateChanged() { canvas.requestPaint(); }
        function onProposalChanged() { canvas.requestPaint(); }
        function onConnectionChanged() { canvas.requestPaint(); }
    }
    onOutputChanged: { selected = -1; canvas.requestPaint(); }
    onSelectedChanged: canvas.requestPaint()
    onLineChanged: canvas.requestPaint()
    onGridChanged: canvas.requestPaint()

    Canvas {
        id: canvas
        anchors.fill: parent

        function draw(ctx, values, color, lineWidth, dashed) {
            if (!values.length) {
                return;
            }
            ctx.beginPath();
            for (var i = 0; i < values.length; i++) {
                var x = i / (values.length - 1) * width, y = view.v2y(Math.max(values[i], view.lowest - 20));
                if (i) { ctx.lineTo(x, y); } else { ctx.moveTo(x, y); }
            }
            ctx.setLineDash(dashed ? [5, 4] : [1, 0]);
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
        }

        onPaint: {
            var ctx = getContext("2d");
            ctx.reset();
            var faint = Qt.rgba(view.grid.r, view.grid.g, view.grid.b, 0.12);
            var text  = Qt.rgba(view.grid.r, view.grid.g, view.grid.b, 0.6);
            ctx.font = "10px sans-serif";
            ctx.lineWidth = 1;
            for (var v = view.highest - 6; v > view.lowest; v -= 6) {
                ctx.strokeStyle = v === 0 ? text : faint;
                ctx.beginPath(); ctx.moveTo(0, view.v2y(v)); ctx.lineTo(width, view.v2y(v)); ctx.stroke();
                ctx.fillStyle = text;
                ctx.fillText(v, 3, view.v2y(v) - 3);
            }
            [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach(function(f) {
                ctx.strokeStyle = faint;
                ctx.beginPath(); ctx.moveTo(view.f2x(f), 0); ctx.lineTo(view.f2x(f), height); ctx.stroke();
                if (f > 20 && f < 20000) {
                    ctx.fillText(f < 1000 ? f : f / 1000 + "k", view.f2x(f) + 3, height - 4);
                }
            });

            var count = (dspWindow.settings.outputs || []).length;
            for (var i = 1; i <= count; i++) {
                if (i !== view.output) {
                    draw(ctx, dsp.curve(i, view.points), Qt.rgba(view.grid.r, view.grid.g, view.grid.b, 0.25), 1, false);
                }
            }
            if (view.selected >= 0) {
                draw(ctx, dsp.curve(view.output, view.points, "band" + (view.selected + 1)), Material.color(Material.Orange), 1, false);
            }
            draw(ctx, dsp.curve(view.output, view.points, "proposal"), Material.color(Material.Green), 2, true);
            draw(ctx, dsp.curve(view.output, view.points), view.line, 2, false);
        }
    }

    Repeater {
        model: view.bands.length

        Rectangle {
            id: point
            property var band: view.bands[index] || ({})
            property string prefix: "out" + view.output + ".eq" + (index + 1)

            width: 22
            height: 22
            radius: 11
            x: view.f2x(band.frequency || 1000) - width / 2
            y: view.v2y(band.gain || 0) - height / 2
            color: view.selected === index ? Material.color(Material.Orange) : Material.backgroundColor
            border.color: view.line
            border.width: 1
            opacity: band.bypass ? 0.35 : 0.9
            z: view.selected === index ? 2 : 1

            Label {
                anchors.centerIn: parent
                text: index + 1
                font.pixelSize: 11
            }

            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.SizeAllCursor
                preventStealing: true
                onPressed: view.selected = index
                onPositionChanged: {
                    var place = mapToItem(view, mouse.x, mouse.y);
                    var ranges = dspWindow.device.ranges;
                    var clamp = function(value, range) { return Math.min(range.max, Math.max(range.min, value)); };
                    dsp.set(point.prefix + ".frequency", clamp(view.x2f(place.x), ranges["out.eq.frequency"]));
                    dsp.set(point.prefix + ".gain", clamp(Math.round(view.y2v(place.y) * 10) / 10, ranges["out.eq.gain"]));
                }
                onDoubleClicked: dsp.set(point.prefix + ".bypass", !point.band.bypass)
                onWheel: {
                    var range = dspWindow.device.ranges["out.eq.q"];
                    view.selected = index;
                    dsp.set(point.prefix + ".q", Math.min(range.max, Math.max(range.min, point.band.q * (wheel.angleDelta.y > 0 ? 1.1 : 1 / 1.1))));
                }
            }
        }
    }
}
