/** Camera fitting for the photographic yard. All dimensions are CSS pixels. */
export function frameAuthScene(width: number, height: number, approach: number, offsetY: number) {
  const viewportWidth = Number.isFinite(width) && width > 0 ? width : 780;
  const viewportHeight = Number.isFinite(height) && height > 0 ? height : 624;
  const progress = Number.isFinite(approach) ? Math.min(1, Math.max(0, approach)) : 0;
  const worldWidth = Math.max(viewportWidth, (viewportHeight * 1122) / 1402);
  const worldHeight = (worldWidth * 1402) / 1122;
  const unit = worldWidth / 50;
  const padding = Math.min(24, viewportHeight * 0.035);
  const zoom = 1 + 0.045 * progress;
  const nearScale = Math.min(
    0.94,
    (viewportHeight - 2 * padding) / (37.96 * unit * zoom),
    (viewportWidth - 2 * padding) / (31.67 * unit * zoom),
  );
  const farScale = Math.min(0.56, nearScale * 0.82);
  const scale = farScale + (nearScale - farScale) * progress;
  const translation = (Number.isFinite(offsetY) ? offsetY : 0) * 5.06 - 1.2;
  // The tyre contact line is 11em below the 25em cargo box.
  const top = viewportHeight + (-1.2 + translation - 37.94 * scale) * unit * zoom;
  const bottom = viewportHeight + (-1.2 + translation + 0.02 * scale) * unit * zoom;
  const coverPan = Math.max(0, worldHeight * zoom - viewportHeight);
  const minPan = Math.max(0, padding - top);
  const maxPan = Math.min(coverPan, viewportHeight - padding - bottom);
  const desiredPan = viewportHeight * (0.44 + 0.06 * progress) - (top + bottom) / 2;
  const pan =
    minPan <= maxPan
      ? Math.max(minPan, Math.min(maxPan, desiredPan))
      : Math.max(0, Math.min(coverPan, desiredPan));

  return {
    cameraTransform: `translate(-50%, ${pan}px) scale(${zoom})`,
    truckTransform: `translateY(${translation}em) scale(${scale})`,
    worldWidth,
    worldHeight,
    zoom,
    scale,
    pan,
    bounds: {
      top: top + pan,
      bottom: bottom + pan,
      left: viewportWidth / 2 - 15.8 * unit * scale * zoom,
      right: viewportWidth / 2 + 15.87 * unit * scale * zoom,
    },
  };
}
