require('should');
const sinon = require('sinon');
const proxyquire = require('proxyquire');
const TableCreateSpy = sinon.spy(function () {
  return 'table-layer-metadata';
});
const FeatureLayerCreateSpy = sinon.spy(function () {
  return 'feature-layer-metadata';
});

describe('layerInfo handler', function () {
  const handlerSpy = sinon.spy();
  const req = {
    app: {
      locals: {},
    },
    body: {},
    query: {},
  };

  beforeEach(() => {
    handlerSpy.resetHistory();
  });

  it('no data', () => {
    const isTableSpy = sinon.spy(function () {
      return true;
    });
    const layerMetadata = proxyquire('./layer-info-handler', {
      './helpers': {
        isTable: isTableSpy,
        TableLayerMetadata: { create: TableCreateSpy },
        FeatureLayerMetadata: { create: FeatureLayerCreateSpy },
      },
      './response-handlers': {
        generalResponseHandler: handlerSpy,
      },
    });
    layerMetadata(req, {});
    handlerSpy.firstCall.args.should.deepEqual([{}, 'table-layer-metadata', {}]);
    isTableSpy.callCount.should.equal(1);
    isTableSpy.firstCall.args.should.deepEqual([{}]);
    TableCreateSpy.callCount.should.equal(1);
    TableCreateSpy.firstCall.args.should.deepEqual([
      {},
      { inputCrs: undefined, sourceSR: undefined },
    ]);
    TableCreateSpy.resetHistory();
  });

  it('isTable === true, returns TableLayerMetadata instance', () => {
    const isTableSpy = sinon.spy(function () {
      return true;
    });
    const layerMetadata = proxyquire('./layer-info-handler', {
      './helpers': {
        isTable: isTableSpy,
        TableLayerMetadata: { create: TableCreateSpy },
        FeatureLayerMetadata: { create: FeatureLayerCreateSpy },
      },
      './response-handlers': {
        generalResponseHandler: handlerSpy,
      },
    });
    layerMetadata(req, {}, { foo: 'bar' });
    handlerSpy.firstCall.args.should.deepEqual([{}, 'table-layer-metadata', {}]);
    isTableSpy.callCount.should.equal(1);
    isTableSpy.firstCall.args.should.deepEqual([{ foo: 'bar' }]);
    TableCreateSpy.callCount.should.equal(1);
    TableCreateSpy.firstCall.args.should.deepEqual([
      { foo: 'bar' },
      { inputCrs: undefined, sourceSR: undefined },
    ]);
    TableCreateSpy.resetHistory();
  });

  it('isTable === false, returns FeatureLayerMetadata instance', () => {
    const isTableSpy = sinon.spy(function () {
      return false;
    });
    const layerMetadata = proxyquire('./layer-info-handler', {
      './helpers': {
        isTable: isTableSpy,
        TableLayerMetadata: { create: TableCreateSpy },
        FeatureLayerMetadata: { create: FeatureLayerCreateSpy },
      },
      './response-handlers': {
        generalResponseHandler: handlerSpy,
      },
    });
    layerMetadata(req, {}, { foo: 'bar' });
    handlerSpy.firstCall.args.should.deepEqual([{}, 'feature-layer-metadata', {}]);
    isTableSpy.callCount.should.equal(1);
    isTableSpy.firstCall.args.should.deepEqual([{ foo: 'bar' }]);
    FeatureLayerCreateSpy.callCount.should.equal(1);
    FeatureLayerCreateSpy.firstCall.args.should.deepEqual([
      { foo: 'bar' },
      { inputCrs: undefined, sourceSR: undefined },
    ]);
    FeatureLayerCreateSpy.resetHistory();
  });
});

describe('layerInfo provider metadata', () => {
  const { layerInfo } = require('..');

  function getLayerInfo(metadata, geometry = null) {
    const data = {
      type: 'FeatureCollection',
      metadata,
      features: [{ type: 'Feature', geometry, properties: { id: 1 } }],
    };
    const res = { status: sinon.stub().returnsThis(), json: sinon.spy() };
    layerInfo({ body: {}, query: {} }, res, data);
    return res.json.firstCall.args[0];
  }

  it('honors disabled pagination on tables', () => {
    const table = getLayerInfo({ supportsPagination: false });
    table.advancedQueryCapabilities.supportsPagination.should.equal(false);
  });

  it('honors disabled pagination on feature layers', () => {
    const geometry = { type: 'Point', coordinates: [1, 2] };
    const layer = getLayerInfo({ supportsPagination: false }, geometry);
    layer.advancedQueryCapabilities.supportsPagination.should.equal(false);
  });

  it('keeps pagination enabled by default or when explicitly enabled', () => {
    getLayerInfo({}).advancedQueryCapabilities.supportsPagination.should.equal(true);
    const layer = getLayerInfo({ supportsPagination: true });
    layer.advancedQueryCapabilities.supportsPagination.should.equal(true);
  });

  it('keeps unrelated defaults when filtering falsy metadata', () => {
    const table = getLayerInfo({
      supportsPagination: false,
      defaultVisibility: false,
      name: '',
      maxRecordCount: 0,
    });

    table.defaultVisibility.should.equal(true);
    table.name.should.equal('Not Set');
    table.maxRecordCount.should.equal(2000);
  });
});
