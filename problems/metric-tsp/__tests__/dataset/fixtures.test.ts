import { describe, expect, it } from 'bun:test'
import { countFixtureFiles, fixtureSha256, loadFixtures } from '../support/fixtures'

const fixtures = loadFixtures()

describe('algorithms-hw2 fixtures', () => {
  it('vendors all 13 TSPLIB instances', () => {
    expect(fixtures).toHaveLength(13)
    expect(countFixtureFiles()).toBe(13)
    expect(fixtures.map(({ name }) => name)).toEqual([
      'berlin52',
      'burma14',
      'ch150',
      'd493',
      'dsj1000',
      'eil51',
      'gr202',
      'gr229',
      'kroA100',
      'kroD100',
      'pcb442',
      'ulysses16',
      'ulysses22',
    ])
    expect(fixtures.map(({ index }) => index)).toEqual(Array.from({ length: 13 }, (_unused, index) => index))

    for (const fixture of fixtures) {
      expect(fixture.optimalLength).toBeGreaterThan(0)
    }
  })

  it.each([
    {
      name: 'berlin52',
      vertices: 52,
      distanceKind: 'euclidean',
      hash: '8496a5838133e3c3eb25a9fa8893b1ac302593fc8dc325350643a0cabd8abadc',
    },
    {
      name: 'burma14',
      vertices: 14,
      distanceKind: 'geographic',
      hash: 'c2f10b100ad1a00bba19094e33ab3c05fb50203352151e23252eba6f85d5c3e7',
    },
    {
      name: 'ch150',
      vertices: 150,
      distanceKind: 'euclidean',
      hash: '05abd424f773269b13477d367e534797aac080fb536a28074a72a9c0ba8064f5',
    },
    {
      name: 'd493',
      vertices: 493,
      distanceKind: 'euclidean',
      hash: 'a017d8773a1bb279356929a3dd196df11d3fae7b9d45cc5e92d3385616252820',
    },
    {
      name: 'dsj1000',
      vertices: 1000,
      distanceKind: 'euclidean',
      hash: '5779caa589ae2b0f0b95881c278b62b37cc63be2b5cd2d717ac623b416b387b6',
    },
    {
      name: 'eil51',
      vertices: 51,
      distanceKind: 'euclidean',
      hash: '66c05ad077ffd64d5778e358bbd16be049f8c8ae880cbd24f034487331d1ccce',
    },
    {
      name: 'gr202',
      vertices: 202,
      distanceKind: 'geographic',
      hash: '3b40933cfe56c6337a30f67782024d1499ee861d99b2f338017147867f251bae',
    },
    {
      name: 'gr229',
      vertices: 229,
      distanceKind: 'geographic',
      hash: 'f1c6e77a14a9464fa937831e98284df2304c95e2091bd90cb724304c6bdebddb',
    },
    {
      name: 'kroA100',
      vertices: 100,
      distanceKind: 'euclidean',
      hash: 'a0eedb4c50f2ba6f2e06f49f2ac03f2d9e37abd7694bebbf77a88953a473f737',
    },
    {
      name: 'kroD100',
      vertices: 100,
      distanceKind: 'euclidean',
      hash: 'e2297d9c40abc8341792e7b785e7a9c04ed21dfda0c667d9388888b4ba8cb52d',
    },
    {
      name: 'pcb442',
      vertices: 442,
      distanceKind: 'euclidean',
      hash: '474e302ad746b45631b3554d3ab64905ee87572b43c750680c45c419cb741634',
    },
    {
      name: 'ulysses16',
      vertices: 16,
      distanceKind: 'geographic',
      hash: '46064545dbb24b7f53b9b26802b422a903d92bc51ab835a73ec15733ab3cac46',
    },
    {
      name: 'ulysses22',
      vertices: 22,
      distanceKind: 'geographic',
      hash: '5d78d3131b51d4130c28495ecc558da9208fbb9a8f4f7d38535421371ba79898',
    },
  ])('pins $name at its upstream bytes and graph shape', async ({ name, vertices, distanceKind, hash }) => {
    const fixture = fixtures.find((candidate) => candidate.name === name)

    if (fixture === undefined) {
      throw new Error(`No vendored fixture is named ${name}`)
    }

    const instance = fixture.load('compressed-sparse-row')

    expect(fixture.vertexCount).toBe(vertices)
    expect(fixture.distanceKind).toBe(distanceKind)
    expect(await fixtureSha256(fixture.fileName)).toBe(hash)

    expect(instance.vertexCount).toBe(vertices)
    expect(instance.distanceKind).toBe(distanceKind)
    expect(instance.points).toHaveLength(vertices)
    expect(instance.distance(vertices - 1, vertices - 1)).toBe(0)
    expect(instance.graph.vertexCount).toBe(vertices)
    expect(instance.graph.edgeCount).toBe((vertices * (vertices - 1)) / 2)
  })
})
