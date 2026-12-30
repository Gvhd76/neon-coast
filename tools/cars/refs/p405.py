import json
# A 1992 Peugeot 405 GLT, the same car from its front corner (f) and its rear corner (r), and another early 405 from the
# side (s). All three show the car's left side: turned over, they stand for the right. Pixel positions on 1900 px wide
# pictures, read off enlarged crops (the helpers turn crop pixels into picture pixels).
f = lambda x, y: [round(x / 1.6, 1), round(y / 1.6 + 100, 1)]
F = lambda x, y: [round(x / 1.6 + 900, 1), round(y / 1.6 + 100, 1)]
r = f
R = lambda x, y: [round(x / 1.6 + 900, 1), round(y / 1.6 + 150, 1)]
s = lambda x, y: [round(x / 1.7, 1), round(y / 1.7, 1)]
T = lambda x, y: [round(x / 1.7 + 940, 1), round(y / 1.7, 1)]
W = 2.669
def S(x, y, z, sd=(0.06, 1, 1), w=1, **v):
    return {'at': [x, y, z], 'sd': list(sd), 'w': w, **{k: list(p) for k, p in v.items()}}
P = {
 'hubR': S(-.78, .29, -1.335, (.02, .02, .002), f=f(265, 1080), r=R(122, 1327), s=s(620, 830)),
 'hubF': S(-.78, .29, 1.334, (.02, .02, .3), f=[967, 936], r=R(1330, 1010), s=T(1080, 820)),
 'gapCrease': S(-.84, .86, -.05, f=f(677, 722), r=R(783, 716), s=s(1480, 417)),
 'gapWin': S(-.82, .95, -.05, f=f(684, 668), r=R(766, 668), s=s(1474, 365)),
 'gapBot': S(-.84, .26, -.05, f=f(690, 1128), r=R(757, 1120), s=s(1492, 797)),
 'gapTop': S(-.6, 1.36, -.25, f=f(800, 340), r=R(587, 298), s=s(1410, 40)),
 'fdCrease': S(-.83, .85, .85, f=f(1197, 784), r=R(1191, 690), s=T(673, 436)),
 'fdBot': S(-.82, .26, .85, f=f(1210, 1230), s=T(677, 797)),
 'fdStrip': S(-.85, .55, .85, f=f(1187, 1003), r=R(1194, 861), s=T(687, 622)),
 'rdCrease': S(-.83, .86, -1.2, f=f(305, 700), r=R(203, 775), s=s(692, 403)),
 'rdElbow': S(-.84, .7, -1.15, f=f(293, 815), r=R(258, 940), s=s(717, 540)),
 'rdBot': S(-.83, .26, -.75, f=f(388, 1073), r=R(375, 1208), s=s(930, 800)),
 'winTip': S(-.78, .98, -1.15, f=f(340, 635), r=R(200, 662), s=s(724, 338), w=.4),
 'stripR': S(-.85, .55, -.9, f=f(350, 890), r=R(352, 1022), s=s(838, 612), w=.6),
 'stripF': S(-.85, .55, 1.1, f=f(1300, 1025), r=R(1258, 850), s=T(830, 622), w=.6),
 'stripM': S(-.857, .55, -.05, (.006, 1, 1), f=f(660, 935), r=R(800, 935), s=s(1497, 622)),
 'lock': S(-.85, .65, -.2, f=f(697, 868), r=R(842, 863), s=s(1557, 553)),
 'hanF': S(-.85, .75, -.15, f=f(693, 783), r=R(830, 772), s=s(1538, 470)),
 'hanR': S(-.85, .75, -1.0, f=f(322, 740), r=R(287, 825), s=s(766, 452)),
 'indT': S(-.76, .72, 1.95, f=F(617, 962), s=T(1478, 503), w=.6),
 'indB': S(-.79, .56, 2.0, f=F(618, 1088), s=T(1500, 584), w=.6),
 'bumFt': S(-.85, .55, 1.65, f=F(312, 1093), s=T(1288, 622), r=R(1428, 815), w=.6),
 'bumRt': S(-.85, .55, -1.65, f=f(195, 862), r=r(1468, 1156), s=s(478, 607), w=.6),
 'hoodF': S(-.62, .73, 1.95, f=F(700, 915)), 'hoodFl': S(.62, .73, 1.95, f=F(1418, 880)),
 'lampIB': S(-.36, .56, 2.12, f=F(1052, 1065)), 'lampIBl': S(.36, .56, 2.12, f=F(1427, 1025)),
 'badge': S(0, .66, 2.15, (.002, 1, 1), f=F(1243, 1003)),
 'scBR': S(-.70, .97, .95, f=f(1250, 650)), 'scBL': S(.70, .97, .95, f=F(655, 650), w=.6),
 'scTR': S(-.55, 1.36, .2, f=f(1078, 332), w=.6), 'scTL': S(.55, 1.36, .2, f=F(262, 382), w=.4),
 'rwBR': S(-.62, 1.0, -1.6, r=r(1362, 718)), 'rwBL': S(.62, 1.0, -1.6, r=r(568, 601)),
 'rwTR': S(-.52, 1.34, -.9, r=r(1595, 392), w=.6), 'rwTL': S(.52, 1.34, -.9, r=r(985, 342), w=.6),
 'lidR': S(-.65, .99, -2.1, r=r(884, 806)), 'lidL': S(.65, .99, -2.1, r=r(158, 675)),
 'tailIT': S(-.42, .78, -2.13, r=r(655, 930)), 'tailITl': S(.42, .78, -2.13, r=r(247, 853)),
 'tailIB': S(-.46, .62, -2.13, r=r(615, 1070)), 'tailIBl': S(.46, .62, -2.13, r=r(261, 976)),
 'tailOT': S(-.79, .78, -2.02, r=r(985, 976), s=s(104, 436), w=.6),
 'tailOB': S(-.81, .6, -2.02, r=r(1004, 1139), s=s(101, 551), w=.6),
}
json.dump({'photos': {'f': 'p405_front.jpg', 'r': 'p405_rear.jpg', 's': 'p405/5.jpg'}, 'width': 1900, 'ppsd': 60,
 'cams': {'f': {'eye': [-5, 1.7, 5], 'at': [0, .6, 0], 'f': 2000, 'pp': [950, 587]}, 'r': {'eye': [-4.5, 1.9, -4.5], 'at': [0, .6, 0], 'f': 2000, 'pp': [950, 611]}, 's': {'eye': [-9, 1.5, .1], 'at': [0, .7, .05], 'f': 3700, 'pp': [950, 312]}},
 'points': P, 'mirror': [['hoodF', 'hoodFl'], ['lampIB', 'lampIBl'], ['scBR', 'scBL'], ['scTR', 'scTL'], ['rwBR', 'rwBL'], ['rwTR', 'rwTL'], ['lidR', 'lidL'], ['tailIT', 'tailITl'], ['tailIB', 'tailIBl']],
 'same': [['hubR', 'hubF', 0], ['hubR', 'hubF', 1]], 'apart': [['hubF', 'hubR', 2, W]]}, open('refs/p405.json', 'w'))
