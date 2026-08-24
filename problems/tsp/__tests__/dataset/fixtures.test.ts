import { fixtureSha256, listFixtureFiles, loadTspFixtures } from '../support/fixtures'

const EXPECTED_SYNTHETIC_DIMENSIONS = [...Array.from({ length: 19 }, (_unused, index) => 10 + index * 5), 200]
const EXPECTED_DRILLING_FILES = ['d198.tsp', 'd493.tsp', 'd657.tsp', 'd1291.tsp', 'd1655.tsp']
const EXPECTED_FILES = [
  'LICENSE.combinatorial-optimization-tsp',
  'PROVENANCE.tsplib',
  ...EXPECTED_SYNTHETIC_DIMENSIONS.map((dimension) => `sim-grid-B-${String(dimension).padStart(3, '0')}.tsp`),
  ...EXPECTED_DRILLING_FILES,
].toSorted()

describe('TSP fixture provenance', () => {
  it('vendors both source families with their notices', () => {
    expect(listFixtureFiles()).toEqual(EXPECTED_FILES)
    expect(loadTspFixtures()).toHaveLength(25)
    expect(loadTspFixtures().filter(({ family }) => family === 'sim-grid-B')).toHaveLength(20)
    expect(loadTspFixtures().filter(({ family }) => family === 'd')).toHaveLength(5)
  })

  it.each([
    ['sim-grid-B-010.tsp', '3effe995c8d8a9a2ae5a214ccf753778fd5e2435e908085e65fd21e6a17cfe82'],
    ['sim-grid-B-050.tsp', 'ddb385d0a9bf834824960e2d22bb056661e6b3cbafa68ab46b933f53ad8a16a6'],
    ['sim-grid-B-200.tsp', '022716fd7932e3c9ad5e9a89092aca6d1409b1abd3fb3ea5769a43636b847e04'],
    ['LICENSE.combinatorial-optimization-tsp', '60e6bd280def6f6778b8124e70a7b6f4187d8b2adb19d112179024801b41125e'],
    ['PROVENANCE.tsplib', 'd5ce21c110aba4c9e6895de33622aa86f2edc86ed00edef83ef76a9164c9d7e7'],
    ['d198.tsp', 'd4383f7a91eabb83f8b1be9b4b7bf98bf15f8c87851ad99e6aa6719046d414df'],
    ['d1655.tsp', 'd0467ac6193c1fcc09038c40691f7cc8bd061004a6ebfaf443e2675e9211f384'],
  ])('pins %s to the copied source bytes', (fileName, expectedHash) => {
    expect(fixtureSha256(fileName)).toBe(expectedHash)
  })

  it.each(loadTspFixtures())('parses $fileName with its source name and dimension', (fixture) => {
    const instance = fixture.load()

    expect(instance.name).toBe(fixture.sourceName)
    expect(instance.points).toHaveLength(fixture.dimension)
  })
})
