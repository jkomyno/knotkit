import { fixtureSha256, listFixtureFiles, loadTspFixtures } from '../support/fixtures'

const EXPECTED_DIMENSIONS = [...Array.from({ length: 19 }, (_unused, index) => 10 + index * 5), 200]
const EXPECTED_FILES = [
  'LICENSE.combinatorial-optimization-tsp',
  ...EXPECTED_DIMENSIONS.map((dimension) => `sim-grid-B-${String(dimension).padStart(3, '0')}.tsp`),
].toSorted()

describe('synthetic TSP fixture provenance', () => {
  it('vendors the complete 20-file synthetic inventory and its source license', () => {
    expect(listFixtureFiles()).toEqual(EXPECTED_FILES)
    expect(loadTspFixtures()).toHaveLength(20)
    expect(listFixtureFiles().some((fileName) => /^d\d+/.test(fileName))).toBe(false)
  })

  it.each([
    ['sim-grid-B-010.tsp', '3effe995c8d8a9a2ae5a214ccf753778fd5e2435e908085e65fd21e6a17cfe82'],
    ['sim-grid-B-050.tsp', 'ddb385d0a9bf834824960e2d22bb056661e6b3cbafa68ab46b933f53ad8a16a6'],
    ['sim-grid-B-200.tsp', '022716fd7932e3c9ad5e9a89092aca6d1409b1abd3fb3ea5769a43636b847e04'],
    ['LICENSE.combinatorial-optimization-tsp', '60e6bd280def6f6778b8124e70a7b6f4187d8b2adb19d112179024801b41125e'],
  ])('pins %s to the copied source bytes', (fileName, expectedHash) => {
    expect(fixtureSha256(fileName)).toBe(expectedHash)
  })

  it.each(loadTspFixtures())('parses $fileName with its source name and dimension', (fixture) => {
    const instance = fixture.load()

    expect(instance.name).toBe(`sim-grid-B-${fixture.dimension}`)
    expect(instance.points).toHaveLength(fixture.dimension)
  })
})
