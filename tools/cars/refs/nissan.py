import json
# Two pictures from the front left corner: a (the Iranian Zamyad Z24, 960 px wide) and j (a Japanese Nissan Junior 140 with the
# same cab and doors, another face, 960 px wide); b: another Zamyad from the front (960 x 960). r: a third Zamyad from behind (960 x 720).
# Wheelbase 2.865 m as published for the Z24.
W = 2.865
def S(x, y, z, sd=(0.06, 1, 1), w=1, **v):
    return {'at': [x, y, z], 'sd': list(sd), 'w': w, **{k: list(p) for k, p in v.items()}}
P = {
 # (Each car stands on its own springs and tyres: its hubs and the ground under it are its own.)
 'hubF': S(.72, .37, 1.55, (.03, .05, .4), a=(518, 500)), 'hubR': S(.72, .37, -1.315, (.03, .05, .4), a=(842, 396)),
 'jhubF': S(.72, .37, 1.55, (.03, .10, .4), j=(534, 372)), 'jhubR': S(.72, .37, -1.315, (.03, .10, .4), j=(866, 304)),
 'gndF': S(.70, 0, 1.55, (.04, .003, .4), a=(506, 620), w=.7), 'gndR': S(.70, 0, -1.315, (.04, .003, .4), a=(828, 493), w=.7),
 'doorF1': S(.80, 1.07, 1.100, (.06, 1, .001), a=(604, 280), j=(629, 159)),       # door gap, front, at the belt
 'doorF2': S(.80, .70, .98, a=(617, 360), j=(643, 248)),
 'doorF3': S(.80, .42, .98, a=(611, 420), j=(638, 306)),       # where the lower fold crosses it
 'doorBot': S(.78, .30, .95, a=(603, 477), j=(627, 366)),
 'doorR0': S(.80, .95, -.05, a=(722, 262), j=(757, 162)),      # rear edge of the door at the belt
 'doorR1': S(.80, .42, -.05, a=(730, 381), j=(764, 283)),      # lower fold at the rear edge
 'doorRB': S(.78, .28, -.05, a=(718, 434), j=(752, 338)),
 'handle': S(.82, .86, .08, a=(714, 285), j=(749, 186)),
 'winRB': S(.76, .97, .05, a=(705, 252), j=(733, 148)),        # rear lower corner of the door glass
 'winRT': S(.66, 1.42, .05, a=(686, 141), j=(714, 40)),
 'winFT': S(.66, 1.42, .55, a=(631, 137), j=(658, 37), w=.7),
 'scBL': S(.72, .98, 1.02, a=(585, 258), j=(605, 144), w=.8, b=(764, 481)),  # the windscreen's corners (rubber)
 'scTL': S(.60, 1.47, .55, a=(612, 131), j=(640, 18), w=.8, b=(752, 325)),
 'scBR': S(-.72, .98, 1.02, a=(239, 250), j=(281, 138), w=.8, b=(281, 485)),
 'scTR': S(-.60, 1.47, .55, a=(305, 127), j=(352, 37), w=.8, b=(336, 342)),
 'bedTop': S(.80, 1.0, -.15, a=(738, 257), j=(772, 152), w=.6),# top edge of the load bed, front end
 'bedTopR': S(.80, 1.0, -2.2, a=(937, 208), j=(951, 151), w=.6),
 'bedFold': S(.82, .93, -.15, a=(735, 277), j=(770, 181), w=.7),
 'bedFoldR': S(.82, .93, -2.2, a=(938, 221), j=(951, 168), w=.6),
 'lamp1L': S(.70, .85, 2.27, a=(394, 370), j=(370, 237), w=.7, b=(711, 616)),
 'lamp1R': S(-.70, .85, 2.27, a=(33, 350), j=(29, 220), w=.7, b=(102, 608)),
 'lamp2L': S(.70, .68, 2.27, a=(398, 425), j=(373, 302), w=.7, b=(713, 694)),
 'lamp2R': S(-.70, .68, 2.27, a=(36, 403), j=(33, 272), w=.7, b=(108, 680)),
 'wingTopL': S(.76, .97, 2.25, a=(413, 337), j=(390, 201), w=.5, b=(747, 572)), 'wingTopR': S(-.76, .97, 2.25, a=(12, 321), j=(10, 191), w=.5, b=(66, 568)),
 'hoodL': S(.60, .88, 2.30, j=(322, 233), b=(649, 622)), 'hoodR': S(-.60, .88, 2.30, j=(50, 221), b=(145, 616)),
 'seamTL': S(.72, .60, 2.36, a=(400, 465), b=(730, 759)), 'seamTR': S(-.72, .60, 2.36, b=(89, 741)),
 'seamBL': S(.72, .45, 2.36, a=(402, 514), b=(728, 831)), 'seamBR': S(-.72, .45, 2.36, b=(97, 804)),
 'grTL': S(.40, .80, 2.3, a=(323, 379), b=(597, 632)), 'grTR': S(-.40, .80, 2.3, a=(84, 361), b=(194, 626)),
 'grBL': S(.40, .60, 2.3, a=(326, 446), b=(600, 735)), 'grBR': S(-.40, .60, 2.3, a=(86, 429), b=(201, 721)),
}
for n, p in dict(hubR=(202, 603), doorR0=(46, 378), doorR1=(49, 494), doorRB=(60, 541), handle=(36, 401), bedTop=(54, 375)).items():
    P[n]['r'] = list(p)
P.update({
 'gndR2': S(.70, 0, -1.33, (.04, .003, .3), r=(222, 716), w=.4),
 'cornL': S(.79, .56, -2.35, (.04, .1, .06), r=(388, 608)), 'cornR': S(-.79, .56, -2.35, (.04, .1, .06), r=(815, 507), w=.5),
 'foldL': S(.80, .68, -2.33, (.04, .02, .08), r=(380, 564), w=.7),
 'lampOT': S(.77, .97, -2.37, (.1, .2, .1), r=(379, 412)), 'lampOB': S(.77, .72, -2.37, (.1, .2, .1), r=(384, 530)),
 'lampIT': S(.67, .97, -2.38, (.1, .2, .1), r=(434, 408)), 'lampIB': S(.67, .72, -2.38, (.1, .2, .1), r=(441, 524)),
 'lampITR': S(-.67, .97, -2.38, (.1, .2, .1), r=(803, 374)), 'lampIBR': S(-.67, .72, -2.38, (.1, .2, .1), r=(806, 453)),
 'gateTL': S(.64, 1.08, -2.38, (.1, .2, .1), r=(440, 358)), 'gateBL': S(.64, .68, -2.38, (.1, .2, .1), r=(449, 538)),
 'gateTR': S(-.64, 1.08, -2.38, (.1, .2, .1), r=(797, 341)), 'gateBR': S(-.64, .68, -2.38, (.1, .2, .1), r=(799, 466)),
 'railL': S(.80, 1.15, -2.36, (.03, .1, .1), r=(405, 352), w=.5), 'railR': S(-.80, 1.15, -2.36, (.03, .1, .1), r=(816, 329), w=.5),
 'bumLT': S(.80, .50, -2.55, (.15, .2, .2), r=(372, 640)), 'bumRT': S(-.80, .50, -2.55, (.15, .2, .2), r=(838, 513)),
 'bumLB': S(.80, .40, -2.55, (.15, .2, .2), r=(372, 672)), 'bumRB': S(-.80, .40, -2.55, (.15, .2, .2), r=(833, 540)),
})
json.dump({'photos': {'a': 'nissan/1.jpg', 'j': 'nissan/2.jpg', 'b': 'Zamyad_Blue.jpg', 'r': 'Tehran_Snapshot_01264.JPG'}, 'width': 960, 'ppsd': 40,
 'cams': {'a': {'eye': [2.6, 1.7, 6.5], 'at': [0, .7, 0], 'f': 1100, 'pp': [480, 320]}, 'j': {'eye': [2.8, 1.3, 5.6], 'at': [0, .7, 0], 'f': 900, 'pp': [480, 255]}, 'b': {'eye': [.6, 1.7, 5.5], 'at': [0, .7, 0], 'f': 1200, 'pp': [480, 480]}, 'r': {'eye': [2.2, 1.4, -4.6], 'at': [0, .8, -1.6], 'f': 1000, 'pp': [480, 360]}},
 'points': P, 'mirror': [['scBL', 'scBR'], ['scTL', 'scTR'], ['lamp1L', 'lamp1R'], ['lamp2L', 'lamp2R'], ['wingTopL', 'wingTopR'], ['hoodL', 'hoodR'], ['seamTL', 'seamTR'], ['seamBL', 'seamBR'], ['grTL', 'grTR'], ['grBL', 'grBR'],
   ['cornL', 'cornR'], ['lampIT', 'lampITR'], ['lampIB', 'lampIBR'], ['gateTL', 'gateTR'], ['gateBL', 'gateBR'], ['railL', 'railR'], ['bumLT', 'bumRT'], ['bumLB', 'bumRB']],
 'same': [['hubR', 'hubF', 0], ['jhubR', 'jhubF', 0], ['jhubF', 'hubF', 2]], 'apart': [['hubF', 'hubR', 2, W], ['jhubF', 'jhubR', 2, W], ['hubF', 'gndF', 2, 0], ['hubR', 'gndR', 2, 0], ['hubR', 'gndR2', 2, 0]]}, open('refs/nissan.json', 'w'))
