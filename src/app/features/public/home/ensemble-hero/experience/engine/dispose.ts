// @ts-nocheck
/* eslint-disable */
export function createResourceDisposer() {
  const disposed = new Set();
  const images = new Set();

  function release(resource) {
    if (!resource || disposed.has(resource)) return;
    disposed.add(resource);
    resource.dispose();
  }

  function texture(resource) {
    if (!resource?.isTexture) return;
    release(resource);
    const image = resource.source?.data;
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap && !images.has(image)) {
      images.add(image);
      image.close();
    }
  }

  function material(resource) {
    if (!resource || disposed.has(resource)) return;
    Object.values(resource).forEach(texture);
    Object.values(resource.uniforms ?? {}).forEach(uniform => texture(uniform.value));
    release(resource);
  }

  function object(root) {
    root.traverse(node => {
      release(node.geometry);
      if (node.isInstancedMesh) release(node);
      if (node.isLight) {
        release(node.shadow);
        texture(node.map);
      }
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach(material);
    });
  }

  return { object, material, texture, release };
}
