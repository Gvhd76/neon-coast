import json
# Two photographs of the Samand LX (a: from the front, b: from behind; both turned over, 1900 px wide): the cabin and doors are the Soren's,
# whose places are known; only the camera and the tail are new.
K = json.load(open('refs/soren_cams.json'))['points']
P = {}
def known(n, uv, sd=.004, w=1): P[n] = {'at': K[n], 'sd': [sd] * 3, 'b': list(uv), 'w': w}
known('hubR', (1135, 805), .015); known('lock', (1523, 445)); known('handleR', (1254, 420), .02, .5); known('handleF', (1535, 402), .02, .5)
known('gapBelt', (1457, 312), .008); known('gapBot', (1483, 678)); known('doorRB', (1262, 748), .01); known('doorFB', (1727, 606), .01)
known('qTop', (1175, 104), .01); known('winFtop', (1327, 82), .01); known('gndR', (1118, 1000), .02, .5)
S = lambda x, y, z, b, sd, w=1: {'at': [x, y, z], 'sd': list(sd), 'b': list(b), 'w': w}
P['badge'] = S(0, .95, -2.2, (333, 390), (.002, 1, .1))
P['plR'] = S(-.26, .85, -2.2, (487, 462), (.02, 1, .05)); P['plL'] = S(.26, .85, -2.2, (229, 446), (.02, 1, .05))
P['tiR'] = S(-.3, .85, -2.2, (524, 450), (.2, 1, .1)); P['tiL'] = S(.3, .85, -2.2, (190, 428), (.2, 1, .1))
F = {}
for n, uv, sd, w in (('hubR', (240, 750), .015, 1), ('lock', (545, 593), .004, 1), ('handleR', (293, 534), .02, .5), ('handleF', (563, 562), .02, .5), ('gapBelt', (547, 479), .008, 1), ('gapBot', (545, 783), .006, 1),
                     ('doorRB', (322, 754), .01, 1), ('doorFB', (922, 828), .01, 1), ('winFtop', (592, 292), .012, .6), ('qTop', (394, 320), .012, .6), ('hubF', (1118, 870), .05, .5)):
    F[n + 'a'] = {'at': K[n], 'sd': [sd] * 3, 'a': list(uv), 'w': w}
A = lambda x, y, z, a, sd, w=1: {'at': [x, y, z], 'sd': list(sd), 'a': list(a), 'w': w}
F['badgeF'] = A(0, .74, 2.2, (1722, 632), (.002, 1, .06))
F['pfR'] = A(-.26, .6, 2.25, (1678, 706), (.015, 1, .06)); F['pfL'] = A(.26, .6, 2.25, (1785, 668), (.015, 1, .06))
P.update(F)
json.dump({'width': 1900, 'ppsd': 80, 'cams': {'a': {'eye': [-6, 1.5, 5], 'at': [0, .6, 0], 'f': 2400, 'pp': [950, 712], 'ppy': 1}, 'b': {'eye': [-4, 1.7, -5], 'at': [0, .6, 0], 'f': 2000, 'pp': [950, 520], 'ppy': 1}}, 'points': P,
 'mirror': [['pfR', 'pfL'], ['plR', 'plL'], ['tiR', 'tiL']]}, open('refs/samand.json', 'w'))
