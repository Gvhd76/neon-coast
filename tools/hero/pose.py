"""Stage 2: re-pose the morphed MakeHuman body into the game's rest pose with dual-quaternion skinning,
and work out the game skeleton for it."""
import numpy as np
from rig import BONES, PARENT, B, top4
from body import unit, frame, rot_axis

CLAV_DROP = 9.0
TOPO = []
while len(TOPO) < len(BONES):
    for i, p in enumerate(PARENT):
        if i not in TOPO and (p < 0 or p in TOPO):
            TOPO.append(i)


def quat_from_mat(R):
    m = R
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        q = [0.25 * s, (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [(m[2, 1] - m[1, 2]) / s, 0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s]
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 2] - m[2, 0]) / s, (m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s]
    else:
        s = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[1, 0] - m[0, 1]) / s, (m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s]
    q = np.array(q)
    return q / np.linalg.norm(q)


def qmul(a, b):
    """Hamilton product of (..., 4) arrays (w, x, y, z)."""
    aw, ax, ay, az = np.moveaxis(a, -1, 0)
    bw, bx, by, bz = np.moveaxis(b, -1, 0)
    return np.stack([aw * bw - ax * bx - ay * by - az * bz,
                     aw * bx + ax * bw + ay * bz - az * by,
                     aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw], axis=-1)


def dq(R, t):
    """Dual quaternion (8,) for rotation R then translation t."""
    q = quat_from_mat(R)
    tq = np.array([0, t[0], t[1], t[2]])
    return np.concatenate([q, 0.5 * qmul(tq, q)])


def dq_apply(D, v):
    """Apply per-vertex unit dual quaternions D (n, 8) to points v (n, 3)."""
    q0, qe = D[:, :4], D[:, 4:]
    n = np.linalg.norm(q0, axis=1, keepdims=True)
    q0, qe = q0 / n, qe / n
    w, x = q0[:, :1], q0[:, 1:]
    # rotate
    r = v + 2 * np.cross(x, np.cross(x, v) + w * v)
    # translation t = 2 * qe * conj(q0)
    conj = q0 * np.array([1, -1, -1, -1])
    t = 2 * qmul(qe, conj)[:, 1:]
    return r + t


class Retarget:
    """Per-bone world rotations from the A-pose to the rest pose, and the resulting joints."""

    def __init__(self, r):
        self.r = r
        J, G = r['J'], r['G']
        self.J = J
        R = [np.eye(3) for _ in BONES]
        self.twist = {}
        for side, sg in (('L', 1), ('R', -1)):
            # Shoulders settle down when the arms hang: drop the collarbones (and the arms with them).
            R[B['clav' + side]] = rot_axis([0, 0, 1], -sg * np.radians(CLAV_DROP))
            sh, el, wr = J[B['upperArm' + side]], J[B['lowerArm' + side]], J[B['hand' + side]]
            s = '.' + side
            u, f = unit(el - sh), unit(wr - el)
            hinge = unit(np.cross(u, f))
            # Target: upper arm 4 degrees out from vertical, forearm straight down, elbow bends forward.
            ab = np.radians(4.0)
            uT = np.array([sg * np.sin(ab), -np.cos(ab), 0.0])
            hT = np.array([-1.0, 0, 0])
            Ru = frame(uT, hT) @ frame(u, hinge).T
            fT = np.array([0, -1.0, 0])
            Rf = frame(fT, hT) @ frame(f, hinge).T
            # Hand: fingers down, thumb forward and a little in (palm towards the thigh).
            mid = np.mean([G(f'finger{i}-1' + s) for i in (3, 4)], axis=0)
            d = unit(mid - wr)
            a = unit(G('finger2-1' + s) - G('finger5-1' + s))
            dT = np.array([0, -1.0, 0])
            aT = unit(np.array([-sg * 0.22, 0, 1.0]))
            Rh = frame(dT, aT) @ frame(d, a).T
            # The forearm twists towards the hand along its length (radius over ulna).
            a1 = Rf @ a
            a1 = unit(a1 - fT * np.dot(a1, fT))
            a2 = unit(aT - fT * np.dot(aT, fT))
            phi = np.arctan2(np.dot(np.cross(a1, a2), fT), np.dot(a1, a2))
            self.twist[side] = (phi, el, wr, fT)
            R[B['upperArm' + side]] = Ru
            R[B['lowerArm' + side]] = Rf  # twist applied per vertex
            for n in ('hand', 'fingers', 'thumb', 'index', 'index2', 'fingers2', 'thumb2'):
                R[B[n + side]] = Rh
            # Legs: straight under the hips, knees forward, soles flat with a slight toe-out.
            hp, kn, an, to = (J[B[n + side]] for n in ('upperLeg', 'lowerLeg', 'foot', 'toe'))
            uL = unit(kn - hp)
            uLT = unit(np.array([-sg * 0.012, -1.0, 0.004]))
            R[B['upperLeg' + side]] = self.arc(uL, uLT)
            lL = unit(an - kn)
            lLT = unit(np.array([sg * 0.004, -1.0, -0.012]))
            R[B['lowerLeg' + side]] = self.arc(lL, lLT)
            fd = to - an
            fdT = fd.copy()
            yaw = np.radians(5.0)
            hz = np.hypot(fd[0], fd[2])
            fdT[0], fdT[2] = sg * np.sin(yaw) * hz, np.cos(yaw) * hz
            Rft = frame(unit(fdT), [0, 1, 0]) @ frame(unit(fd), [0, 1, 0]).T
            R[B['foot' + side]] = Rft
            R[B['toe' + side]] = Rft
        self.R = R
        # Joints of the rest pose by forward kinematics.
        JT = np.zeros_like(J)
        for i in TOPO:
            p = PARENT[i]
            JT[i] = J[i] if p < 0 else JT[p] + R[p] @ (J[i] - J[p])
        self.JT = JT

    @staticmethod
    def arc(a, b):
        a, b = unit(a), unit(b)
        ax = np.cross(a, b)
        s = np.linalg.norm(ax)
        if s < 1e-9:
            return np.eye(3)
        return rot_axis(ax, np.arctan2(s, np.dot(a, b)))

    def bone_dq(self, i):
        return dq(self.R[i], self.JT[i] - self.R[i] @ self.J[i])

    def apply(self, pos, acc):
        """Re-pose points with per-vertex weights acc (n, nbones) by dual-quaternion blending."""
        n = pos.shape[0]
        D = np.zeros((n, 8))
        base = {i: self.bone_dq(i) for i in range(len(BONES))}
        # Pivot quaternion per vertex: its heaviest bone, for sign consistency.
        heavy = np.argmax(acc, axis=1)
        piv = np.array([base[i][:4] for i in range(len(BONES))])[heavy]
        for i in range(len(BONES)):
            w = acc[:, i]
            m = w > 0
            if not m.any():
                continue
            name = BONES[i]
            if name.startswith('lowerArm'):
                phi, el, wr, fT = self.twist[name[-1]]
                L = np.linalg.norm(wr - el)
                t = np.clip(((pos[m] - el) @ unit(wr - el)) / L, 0, 1)
                t = t * t * (3 - 2 * t)
                tw = 0.1 + 0.9 * t
                Rf = self.R[i]
                # Batch: rotation = rot(fT, ang) @ Rf about the rest elbow.
                angs = phi * tw
                c, s = np.cos(angs / 2), np.sin(angs / 2)
                qt = np.stack([c, s * fT[0], s * fT[1], s * fT[2]], axis=1)
                q0 = quat_from_mat(Rf)
                q = qmul(qt, np.broadcast_to(q0, qt.shape))
                elT = self.JT[i]
                # v' = Rt (Rf (v - el) ) + elT  ->  translation = elT - Rt Rf el
                Rel = self._rotate(q, np.broadcast_to(el, (len(q), 3)))
                tt = elT - Rel
                tq = np.concatenate([np.zeros((len(q), 1)), tt], axis=1)
                Dm = np.concatenate([q, 0.5 * qmul(tq, q)], axis=1)
            else:
                Dm = np.broadcast_to(base[i], (m.sum(), 8)).copy()
            sign = np.sign(np.sum(Dm[:, :4] * piv[m], axis=1, keepdims=True))
            sign[sign == 0] = 1
            D[m] += w[m, None] * sign * Dm
        return dq_apply(D, pos)

    @staticmethod
    def _rotate(q, v):
        w, x = q[:, :1], q[:, 1:]
        return v + 2 * np.cross(x, np.cross(x, v) + w * v)

    def hand_twist(self, side):
        return self.twist[side][0]
