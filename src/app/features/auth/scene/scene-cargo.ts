import { SceneEquipment } from './scene-state';
import { frameAuthScene } from './scene-framing';

const media: Record<
  SceneEquipment,
  { id: string; viewBox: string; aspect: number; widthEm: number; heightRatio: number }
> = {
  chair: { id: 'ch', viewBox: '0 0 376 584', aspect: 376 / 584, widthEm: 5.2, heightRatio: 1 },
  table: { id: 'tb', viewBox: '0 0 618 416', aspect: 618 / 416, widthEm: 9.5, heightRatio: 0.78 },
  speaker: { id: 'sp', viewBox: '0 0 358 592', aspect: 358 / 592, widthEm: 5.3, heightRatio: 1.05 },
  light: { id: 'lt', viewBox: '0 0 354 626', aspect: 354 / 626, widthEm: 6.3, heightRatio: 1.48 },
};
const round = (value: number) => Math.round(value * 10) / 10;

/** Two grounded groups keep a clear center lane and leave the status corner unobstructed. */
export function layoutSceneCargo(
  cargo: readonly SceneEquipment[],
  width: number,
  height: number,
  frame: ReturnType<typeof frameAuthScene>,
) {
  const side = Math.max(14, width * 0.035);
  const gap = Math.max(5, Math.min(14, width * 0.016));
  const totalRatio = cargo.reduce(
    (sum, kind) => sum + media[kind].aspect * media[kind].heightRatio,
    0,
  );
  const baseHeight = Math.min(
    148,
    height * 0.19,
    (width - 2 * side - 2 * gap - width * 0.25) / totalRatio,
  );
  const pieces = cargo.map((kind) => ({
    kind,
    ...media[kind],
    height: round(baseHeight * media[kind].heightRatio),
    width: round(baseHeight * media[kind].heightRatio * media[kind].aspect),
  }));
  const lefts = [
    side + Math.max(0, pieces[1].width * 0.45 - pieces[0].width * 0.15),
    side,
    width - side - pieces[2].width,
    width - side - pieces[3].width - Math.max(0, pieces[2].width * 0.55 - pieces[3].width * 0.15),
  ];
  const ground = height - Math.max(58, height * 0.075);
  const vehicleWidth = frame.bounds.right - frame.bounds.left;
  const vehicleCenter = (frame.bounds.left + frame.bounds.right) / 2;
  const sourceGround = frame.bounds.top + ((frame.bounds.bottom - frame.bounds.top) * 944) / 1330;
  return pieces.map((piece, index) => {
    const left = round(lefts[index]);
    const rear = index === 0 || index === 3;
    const floor = ground - (rear ? Math.min(42, baseHeight * 0.28) : 0);
    const sourceX = vehicleCenter + (index - 1.5) * vehicleWidth * (821 / 1182) * 0.19;
    return {
      ...piece,
      left,
      top: round(floor - piece.height),
      dx: round(sourceX - left - piece.width / 2),
      dy: round(sourceGround - floor),
      sourceScale:
        (piece.widthEm * 0.76 * (frame.worldWidth / 50) * frame.scale * frame.zoom) / piece.width,
      depth: rear ? 1 : 2,
    };
  });
}
