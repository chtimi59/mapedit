import { expect, test } from 'vitest'
import { Pt } from './types'
import { homographyFrom4Points } from './homography'

const RECTANGLE: Pt[] = [
    [10, 10],
    [100, 10],
    [100, 100],
    [10, 100]
]

function printMatrix(m: number[] | null) {
  if (m) {
    console.log(
      `${m[0].toFixed(3)} ${m[1].toFixed(3)} ${m[2].toFixed(3)}\n` +
      `${m[3].toFixed(3)} ${m[4].toFixed(3)} ${m[5].toFixed(3)}\n` +
      `${m[6].toFixed(3)} ${m[7].toFixed(3)} ${m[8].toFixed(3)}`
    )
  } else {
    console.log('null')
  }
}

function transform(pt: Pt, m: number[] | null): Pt {
  if (!m) { throw "m is null"}
  const [x, y] = pt
  const [h11, h12, h13, h21, h22, h23, h31, h32, h33] = m
  const w = (h31 * x + h32 * y + h33)
  const X = (h11 * x + h12 * y + h13) / w
  const Y = (h21 * x + h22 * y + h23) / w
  return [X, Y]
}

function round(m: number[] | null): number[] | null {
  if (!m) return null
  return m.map((v) => parseFloat(v.toFixed(3)))
}

type Input = {
  src: Pt[]
  dst: Pt[]
  sz: number
}

test('identity', () => {
  const test: Input = {
    "src": RECTANGLE,
    "dst": RECTANGLE,
    "sz": 4
  }
  const h = round(homographyFrom4Points(test.src, test.dst, test.sz))
  printMatrix(h)
  // should be identity matrix
  expect(h).toStrictEqual([ //
    1, 0, 0, //
    0, 1, 0, //
    0, 0, 1 //
  ])
})

test('homography', () => {
  const test: Input = {
    "src": RECTANGLE,
    "dst": [
        [ 197, 153 ],
        [ 247, 168 ],
        [ 250, 187 ],
        [ 207, 192 ]
    ],
    "sz": 4
  }
  for (let i = 0; i<4; i++) {
    const h = homographyFrom4Points(test.src, test.dst, test.sz)
    const result = round(transform(test.src[i], h))
    expect(result).toStrictEqual(test.dst[i])
  }
})

test('similarity', () => {
  const test: Input = {
    "src": RECTANGLE,
    "dst": [
        [ 197, 153 ],
        [ 247, 168 ],
        [ 232, 218 ],
        [ 182, 203 ]
    ],
    "sz": 2
  }
  for (let i = 0; i<4; i++) {
    const h = homographyFrom4Points(test.src, test.dst, test.sz)
    const result = round(transform(test.src[i], h))
    expect(result).toStrictEqual(test.dst[i])
  }
})

test('translation', () => {
  const dx=200
  const dy=300
  const test: Input = {
    "src": RECTANGLE,
    "dst": [
        [ RECTANGLE[0][0]+dx, RECTANGLE[0][1]+dy ],
        [ RECTANGLE[1][0]+dx, RECTANGLE[1][1]+dy ],
        [ RECTANGLE[2][0]+dx, RECTANGLE[2][1]+dy ],
        [ RECTANGLE[3][0]+dx, RECTANGLE[3][1]+dy ],
    ],
    "sz": 1
  }
  for (let i = 0; i<4; i++) {
    const h = homographyFrom4Points(test.src, test.dst, test.sz)
    const result = round(transform(test.src[i], h))
    expect(result).toStrictEqual(test.dst[i])
  }
})
