function transformToPbfGeometry(geometry, transform) {
  if (!geometry) {
    return null;
  }

  if (isPoint(geometry)) {
    return transformPoint(geometry, transform);
  }

  if (isPolyline(geometry)) {
    return transformPolyline(geometry, transform);
  }

  if (isPolygon(geometry)) {
    return transformPolygon(geometry, transform);
  }

  if (isMultipoint(geometry)) {
    return transformMultipoint(geometry, transform);
  }

  throw new Error(`Unknown geometry type: ${JSON.stringify(geometry)}`);
}

function isMultipoint(json) {
  return json.points !== undefined;
}

function isPoint(json) {
  return json.x !== undefined && json.y !== undefined;
}

function isPolyline(json) {
  return json.paths !== undefined;
}

function isPolygon(json) {
  return json.rings !== undefined;
}

function transformMultipoint(geometry, transform) {
  const points = transformPoints(geometry.points, transform);
  return {
    lengths: [points.length],
    coords: points.flat(),
  };
}

function transformPoint({ x, y, z }, transform) {
  return {
    lengths: [1],
    coords: transformCoordsArray([[x, y, z]], transform).flat(),
  };
}

function transformPolygon(geometry, transform) {
  const rings = transformRings(geometry.rings, transform);

  return {
    lengths: rings.map((ring) => ring.length),
    coords: rings.flat().flat(),
  };
}

function transformPolyline(geometry, transform) {
  const paths = transformPaths(geometry.paths, transform);

  return {
    lengths: paths.map((path) => path.length),
    coords: paths.flat().flat(),
  };
}

function quantizeX(x, scale, translate) {
  return Math.round((x - translate) / scale);
}

function quantizeY(y, scale, translate) {
  return Math.round((translate - y) / scale);
}

function quantizeZ(z, scale, translate) {
  return Math.round(((z || 0) - translate) / scale);
}

// X and Y are delta-encoded. Z, sent only if the transform has a zScale, is absolute like in
// ArcGIS services. M is never sent, because the header doesn't declare it.
function transformCoordsArray(coordsArray, transform) {
  const {
    scale: { xScale, yScale, zScale },
    translate: { xTranslate, yTranslate, zTranslate },
  } = transform;
  const includeZ = zScale !== undefined;
  const result = [];
  let prevX = 0;
  let prevY = 0;
  let prevZ;

  coordsArray.forEach((coords, i) => {
    const x = quantizeX(coords[0], xScale, xTranslate);
    const y = quantizeY(coords[1], yScale, yTranslate);
    const z = includeZ ? quantizeZ(coords[2], zScale, zTranslate) : undefined;

    if (i > 0 && x === prevX && y === prevY && z === prevZ) {
      return;
    }

    result.push(includeZ ? [x - prevX, y - prevY, z] : [x - prevX, y - prevY]);
    prevX = x;
    prevY = y;
    prevZ = z;
  });

  return result;
}

function transformPoints(points, transform) {
  return transformCoordsArray(points, transform);
}

function transformRings(rings, transform) {
  const result = [];

  for (let i = 0; i < rings.length; i++) {
    const ring = transformCoordsArray(rings[i], transform);

    result.push(ring);
  }

  return result.filter((ring) => ring.length > 1);
}

function transformPaths(paths, transform) {
  const result = [];

  for (let i = 0; i < paths.length; i++) {
    const path = transformCoordsArray(paths[i], transform);

    result.push(path);
  }

  return result.filter((ring) => ring.length > 1);
}

module.exports = {
  transformToPbfGeometry,
};
