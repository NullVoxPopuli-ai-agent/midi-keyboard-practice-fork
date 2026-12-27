import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";

import { modifier } from "ember-modifier";

export interface Size {
  width: number;
  height: number;
}

export interface Signature {
  Element: HTMLCanvasElement;
  Args: {
    /** Runs again when something that it reads changes, such as the position of playback */
    draw: (context: CanvasRenderingContext2D, size: Size) => void;
  };
}

/** A canvas that fills its parent, and that is sharp on each screen */
export class LiveCanvas extends Component<Signature> {
  @tracked size: Size = { width: 0, height: 0 };

  measure = modifier((canvas: HTMLCanvasElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) this.size = { width: entry.contentRect.width, height: entry.contentRect.height };
    });

    observer.observe(canvas);

    return () => observer.disconnect();
  });

  draw = modifier((canvas: HTMLCanvasElement) => {
    const { width, height } = this.size;
    const context = canvas.getContext("2d");

    if (!context || width === 0 || height === 0) return;

    const scale = window.devicePixelRatio;
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);

    // a new size clears the canvas, even when it is the same
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

    context.setTransform(scale, 0, 0, scale, 0, 0);
    this.args.draw(context, { width, height });
  });

  <template>
    <canvas class="canvas" role="img" {{this.measure}} {{this.draw}} ...attributes></canvas>

    <style scoped>
      .canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
    </style>
  </template>
}
