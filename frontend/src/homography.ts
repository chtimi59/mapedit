import type { Pt } from './types'

function _IdentityMatrix(sz: number) : number[] {
  const m = new Array(sz * sz).fill(0)
  for (let i = 0; i < sz; i++) m[i * sz + i] = 1
  return m
}


// Solve Linear System ?
//
// example with n=2 => 2 unknowns { s1, s2 } where we need 2 equations (l1, l2)
//
// (l1)   B1 = a11.s1 + a12.s2
// (l2)   B2 = a21.s1 + a22.s2
//
// It's a basically a matrix multiplication
// [A] x [s] = [B]
//
// # Solution 1: (Cramer)
// ---------------------------------
// WARNING: Do not work if det(A) = 0
//
//          | a11 a12 |
// det(A) = | a21 a22 | = a11 * a22 - a12 * a21
//
// Then we actually just need to consider matrix "Ai" where column i is replace by B
//
//           | B1 a12 |
// det(A1) = | B2 a22 | = B1 * a22 - a12 * B2
//
// s1 = det(A1) / det(A) = (B1 * a22 - a12 * B2) / (a11 * a22 - a12 * a21)
//
//           | a11 B1 |
// det(A1) = | a21 B2 | = a11 * B2 - B1 * a21
//
// s2 = det(A2) / det(A) = (a11 * B2 - B1 * a21) / (a11 * a22 - a12 * a21)


// # Solution 2: (Inverse matrix)
// -------------
//
// A x s = B
// inv(A) x (A) x s = inv(A) x B
// s = inv(A) x B
//
// inv(A) = 1/det(A) * transpose(adjacente(A))


// # Solution 3: (Gaussian elimination)
// ----------------
// (l1)   B1 = a11.s1 + a12.s2
// (l2)   B2 = a21.s1 + a22.s2
//
// we will progressively eliminate variables to reduce the system to a triangular form
// (l1)   B1 = a11.s1 + a12.s2
//
// (l2')  l2 - (a21/a11) * l1
//        B2 - (a21/a11) * B1 = 0.s1 + (a22 - (a21/a11)*a12).s2
//


// # Solution 4: Gauss-Jordan
// ----------------
// Inspired from Solution 3
// Augmented matrix method to melt A and B into a single matrix [A|B]
//
//         a11, a12, B1
// [A|B] = a21, a22, B2
//
// after elimination we will have
//
//         1, 0, s1
// [A|B] = 0, 1, s2


// # Solution 5: specialized for Similarity transformation
// ----------------
//
// a = s*cos(angle), b = s*sin(angle), and a (dx, dy) translation
//
//  a  -b   dx
//  b   a   dy
//  0   0   1
//
// (l1) X1 = a.x1 + b.y1 + dx
// (l2) Y1 = -b.x1 + a.y1 + dy
// (l3) X2 = a.x2 + b.y2 + dx
// (l4) Y2 = -b.x2 + a.y2 + dy
//
// -> Operation l3-l1 and l4-l2 to eliminate dx, dy
// (l5) X1 - X2 = a.(x1-x2) + b.(y1-y2)
// (l6) Y1 - Y2 = -b.(x1-x2) + a.(y1-y2)
//
// -> Operation l5 x (x1-x2) and l6 x (y1-y2) to eliminate b
// (X1-X2).(x1-x2) = a.(x1-x2)^2 + b.(y1-y2)(x1-x2)
// (Y1-Y2).(y1-y2) = -b.(x1-x2)(y1-y2) + a.(y1-y2)^2

// -> Operation sum both and find a
// (X1-X2).(x1-x2) + (Y1-Y2).(y1-y2) = a.((x1-x2)^2 + (y1-y2)^2)
// a = ((X1-X2).(x1-x2) + (Y1-Y2).(y1-y2)) / ((x1-x2)^2 + (y1-y2)^2)
//
// -> Then we can find b by eliminating a in the same way
// b = ((X1-X2).(y1-y2) - (Y1-Y2).(x1-x2)) / ((x1-x2)^2 + (y1-y2)^2)
//
// -> dx, dy can then be computed from one of the two points
// dx = X1 - a.x1 - b.y1
// dy = Y1 + b.x1 - a.y1
//
//
// Note geometrically, we can also find a and b
// by considering the dot and cross product of the two vectors U = (x1-x2, y1-y2) and V = (X1-X2, Y1-Y2):
//
// dot(U, V) = Ux.Vx + Uy.Vy = ||U|| * ||V|| * cos(theta)
// cross(U, V) = Ux.Vy - Uy.Vx = ||U|| * ||U|| * sin(theta)
//
// so sine ||V|| = ||U|| * s, then
//        dot(U, V) / ||U||^2 = s * cos(theta) = a
//        cross(U, V) / ||U||^2 = s * sin(theta) = b
//

function _solveLinearSystem(a: number[][], b: number[]): number[] | null {
  const n = b.length

  const aug = a.map((row, i) => [...row, b[i]])

  // Gauss-Jordan elimination

  // for each column
  for (let col = 0; col < n; col++) {

    // 1- Find pivot row
    let pivot = col
    for (let r = col + 1; r < n; r++) {
      // try to find the best pivot row (largest absolute value in the column)
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r
    }
    if (Math.abs(aug[pivot][col]) < 1e-12) return null
    // if pivot row is not the current row, swap them
    if (pivot !== col) {
      const tmp = aug[col]
      aug[col] = aug[pivot]
      aug[pivot] = tmp
    }

    // 2- Normalize row with pivot
    const div = aug[col][col]
    for (let c = col; c <= n; c++) aug[col][c] /= div

    // 3- Eliminate other rows
    for (let r = 0; r < n; r++) {
      if (r === col) continue

      const factor = aug[r][col]
      if (factor === 0) continue

      // subtract factor * pivot row from current row
      for (let c = col; c <= n; c++) {
        aug[r][c] -= factor * aug[col][c]
      }
    }
  }

  // Extract solution from augmented matrix
  // The solution is in the last column of the augmented matrix, since other columns have been reduced to the identity matrix.
  // [
  //   [1, 0, x_solution],
  //   [0, 1, y_solution]
  // ]
  return aug.map((row) => row[n])
}

export function homographyFrom4Points(src: Pt[], dst: Pt[], sz: number): number[] | null {
  if (src.length < 4 || dst.length < 4) return null
  //console.log({src, dst, sz})

  if (sz == 1) {
    // Trivial translation
    const dx = dst[0][0] - src[0][0]
    const dy = dst[0][1] - src[0][1]
    const h = _IdentityMatrix(3)
    h[2] = dx
    h[5] = dy
    return h
  }

  if (sz == 2) {
    // Matrix Homogneous for Similarity transformation (Rotation -> Scale ->  Translation)
    //
    // s: scale factor
    // a: rotation angle
    // dx,dy: translation
    //
    //   s*cos(a)  -s*sin(a)  dx
    //   s*sin(a)   s*cos(a)  dy
    //   0          0         1
    //
    // 4 unknowns: s0, s1, s2, s3 => 2 XY points are enough to solve the system
    //
    //    s0    s1   s2
    //    -s1   s0   s3
    //    0     0    1
    //
    const A: number[][] = []
    const B: number[] = []
    for (let i = 0; i < 2; i++) {
      const [x, y] = src[i]
      const [X, Y] = dst[i]
      A.push([
        x, y, 1, 0 // s0 s1 s2, s3
      ])
      B.push(X)

      A.push([
        y, -x, 0, 1 // s0 s1 s2, s3
      ])
      B.push(Y)
    }
    const s = _solveLinearSystem(A, B)
    if (!s) return null
    const h = _IdentityMatrix(3)
    h[0] = s[0]
    h[1] = s[1]
    h[2] = s[2]
    h[3] = -s[1]
    h[4] = s[0]
    h[5] = s[3]
    return h
  }

  if (sz == 4) {
    // Matrix Homogneous for Homographic transformation
    const A: number[][] = []
    const B: number[] = []
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i]
      const [X, Y] = dst[i]
      A.push([
        x, y, 1,       // h0 h1 h2
        0, 0, 0,       // h3 h4 h5
        -x * X, -y * X // h6 h7 1
      ])
      B.push(X)
      A.push([
        0, 0, 0,        // h0 h1 h2
        x, y, 1,        // h3 h4 h5
        -x * Y, -y * Y  // h6 h7 1
      ])
      B.push(Y)
    }
    const h = _solveLinearSystem(A, B)
    if (!h) return null
    return [
      //
      h[0], h[1], h[2],//
      h[3], h[4], h[5],//
      h[6], h[7], 1//
    ]
  }

  return null
}

function _matrix3dFromHomography(h: number[]): string {
  //console.log('homography', h)
  const [
    //
    h11, h12, h13, //
    h21, h22, h23, //
    h31, h32, h33, //
  ] = h
  return `matrix3d(${[
    // column 1
    h11,
    h21,
    0,
    h31,
    // column 2
    h12,
    h22,
    0,
    h32,
    // column 3
    0,
    0,
    1,
    0,
    // column 4
    h13,
    h23,
    0,
    h33,
  ].join(',')})`
}

export function matrix3dFromControlPoints(src: Pt[], dst: Pt[], sz: number): string {
  const h = homographyFrom4Points(src, dst, sz)
  return h ? _matrix3dFromHomography(h) : ''
}
