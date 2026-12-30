"""楽団。楽器の名前 → 録音の粒 (bank.py) の組"""
import functools
import re

import found as F
from bank import VCSL, VSCO, drumkit, folder, found, gm, hits

W = VSCO + '/Woodwinds'
B = VSCO + '/Brass'
S = VSCO + '/Strings'
P = VSCO + '/Percussion'
P1 = VSCO + '/VSCO 1 Percussion'
VI = VCSL + '/Idiophones/Struck Idiophones'
VM = VCSL + '/Membranophones/Struck Membranophones'
KIT = {}


def reg(f):
    KIT[f.__name__] = functools.lru_cache(maxsize=None)(f)
    return f


V = r'_v(\d)'


# ---- 吹く ----
@reg
def clarinet():
    return folder(W + '/Clarinet/susLong', V)


@reg
def clarinet_st():
    return folder(W + '/Clarinet/stac', V, sustained=False)


@reg
def flute():
    return folder(W + '/Flute/susNV', V)


@reg
def flute_st():
    return folder(W + '/Flute/stac', V, sustained=False)


@reg
def piccolo():
    return folder(W + '/Piccolo/Sus', lambda b: 1)


@reg
def piccolo_st():
    return folder(W + '/Piccolo/Stac', lambda b: 1, sustained=False)


@reg
def trumpet():
    return folder(B + '/Trumpet/sus', V)


@reg
def trumpet_vib():
    return folder(B + '/Trumpet/susvib', V)


@reg
def trumpet_st():
    return folder(B + '/Trumpet/stac', V, sustained=False)


@reg
def trumpet_harmon():
    return folder(B + '/Trumpet/harmonM-sus', V, lays=(3, 2))


@reg
def trumpet_straight():
    return folder(B + '/Trumpet/straightM-sus', V, lays=(3, 2))


@reg
def trombone():
    return folder(B + '/Tenor Trombone/sus', V)


@reg
def trombone_st():
    return folder(B + '/Tenor Trombone/stac', V, sustained=False)


@reg
def trombone_fall():
    return folder(B + '/OldTrombone/Fall', lambda b: 1, sustained=False)


@reg
def tuba():
    return folder(B + '/Tuba/sus', V)


@reg
def tuba_st():
    return folder(B + '/Tuba/stac', V, sustained=False)


@reg
def sax():
    return folder(VCSL + '/Aerophones/Reed Aerophones/Tenor Saxophone/Non-Vibrato', r'_vl(\d)')


@reg
def sax_st():
    return folder(VCSL + '/Aerophones/Reed Aerophones/Tenor Saxophone/Staccato', r'_vl(\d)', sustained=False)


# ---- こする・はじく ----
@reg
def violin():
    return folder(S + '/Solo Violin/Arco Vib', lambda b: {'p': 1, 'mf': 2, 'f': 3}.get(re.search(r'_([a-z]+)\.wav', b)[1], 2), octave=0)


@reg
def violins():
    return folder(S + '/Violin Section/susVib', V)


@reg
def violins_spic():
    return folder(S + '/Violin Section/Spic', V, sustained=False)


@reg
def violins_pizz():
    return folder(S + '/Violin Section/Pizz', V, sustained=False)


@reg
def violins_trem():
    return folder(S + '/Violin Section/Trem', V)


@reg
def violas():
    return folder(S + '/Viola Section/susvib', V)


@reg
def cellos():
    return folder(S + '/Cello Section/susvib', V)


@reg
def cellos_spic():
    return folder(S + '/Cello Section/spic', V, sustained=False)


@reg
def cellos_pizz():
    return folder(S + '/Cello Section/pizzT', V, sustained=False)


@reg
def contrabass():
    return folder(S + '/Solo Contrabass/SusVib', V)


@reg
def bass_pizz():
    return folder(S + '/Solo Contrabass/Pizz', V, sustained=False)


@reg
def bass_ac():
    """サウンドフォントのウッドベース。指の当たりがはっきりしている"""
    return gm(32, sustained=False)


@reg
def nylon():
    return gm(24, sustained=False, vels=(50, 100, 124))


@reg
def steel():
    return gm(25, sustained=False, vels=(50, 100, 124))


@reg
def jazzgt():
    return gm(26, sustained=False, vels=(60, 110))


@reg
def banjo():
    return gm(105, sustained=False)


@reg
def dantranh():
    return folder(VCSL + '/Chordophones/Zithers/Dan Tranh/Normal', lambda b: 2 if '_ff' in b or '_f_' in b else 1, sustained=False)


@reg
def koto():
    """伽耶琴の録音。絹糸で、箏とほとんど同じ響き"""
    return found(F.KAYA, False, 'koto')


# ---- 鍵盤・板 ----
@reg
def mbox():
    return found(F.MBOX, False, 'mbox')


@reg
def harmonium():
    return found(F.HARMO, True, 'harmonium')


@reg
def accordion():
    return gm(21)


@reg
def accordion2():
    return gm(21, bank=8)


@reg
def piano():
    return gm(0, sustained=False, vels=(45, 80, 115))


@reg
def vibes():
    return folder(VI + '/Vibraphone/Hard Mallets', V, sustained=False)


@reg
def vibes_soft():
    return folder(VI + '/Vibraphone/Soft Mallets', V, sustained=False)


@reg
def glock():
    return folder(VI + '/Glockenspiel', lambda b: 3 if 'loud' in b else (2 if 'medium' in b else 1), sustained=False)


@reg
def xylo():
    return folder(VI + '/Xylophone/Hard Mallets', lambda b: 2 if '_ff' in b else 1, sustained=False)


@reg
def celesta():
    return gm(8, sustained=False)


# ---- 打つ ----
def H(name, pat, lays=None):
    KIT[name] = functools.lru_cache(maxsize=None)(lambda: hits(pat, lays))


H('bd_big', P + '/BDrumNewhit_v[3-7]*.wav', 4)
H('bd_giant', P1 + '/drums/other/ethnic/giant/mallet/*hit*.wav', 3)
H('giant_stick', P1 + '/drums/other/ethnic/giant/sticks/*hit*.wav', 3)
H('giant_rim', P1 + '/drums/other/ethnic/giant/*rimshot*.wav', 1)
H('bd2', VM + '/Bass Drum 2/bassdrum_hit_*.wav', 4)
H('bd_muted', P1 + '/drums/bass/bdrum_muted_*.wav', 4)
H('tenor_l', P1 + '/drums/tenor/tenor_lower/*.wav', 5)
H('tenor_h', P1 + '/drums/tenor/tenor_higher/*.wav', 5)
H('giant_hand', P1 + '/drums/other/ethnic/giant/hand/*hit*.wav', 4)
H('ethnic_h', P1 + '/drums/other/ethnic/congo/open/ethnicHigh*.wav', 1)
H('ethnic_l', P1 + '/drums/other/ethnic/congo/open/ethnicLow*.wav', 3)
H('crash_tight', P1 + '/varMetal/Cymbals/clash/crash_hit_ff*tight.wav', 1)
H('crash_loose', P1 + '/varMetal/Cymbals/clash/crash_hit_*loose*.wav', 3)
H('susp_roll', P1 + '/varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc.wav', 1)
H('cym_clash', VI + '/Clash Cymbals 1/cymbal_crash*.wav', 3)
H('cym_susp', P + '/susCymb1-hitstick_*.wav', 4)
H('cym_mallet', P + '/susCymb1-hit_*.wav', 4)
H('cym_bell', P + '/susCymb1-hit-bell*.wav', 3)
H('hat', VI + '/Hi-Hat Cymbal/HiHat_HitC_*.wav', 4)
H('hat_foot', VI + '/Hi-Hat Cymbal/HiHat_Close_*.wav', 1)
H('hat_loose', VI + '/Hi-Hat Cymbal/HiHat_HitLoose_*.wav', 1)
H('woodblock', VI + '/Woodblock/*.wav', 3)
H('claves', VI + '/Claves/Claves[12]_*.wav', 3)
H('cowbell', VI + '/Cowbells/Cowbell1_Hit*.wav', 3)
H('cowbell_m', VI + '/Cowbells/Cowbell1_Muted*.wav', 2)
H('cowbell2', VI + '/Cowbells/Cowbell2_Normal*.wav', 2)
H('cowbell2_m', VI + '/Cowbells/Cowbell2_Muted*.wav', 2)
H('shaker_dn', VI + '/Shaker, Small/Mid_ShakerHighFaster_Down*.wav', 1)
H('shaker_up', VI + '/Shaker, Small/Mid_ShakerHighFaster_Up*.wav', 1)
H('maraca', P1 + '/varWood/maraca[1-5].wav', 2)
H('cabasa', P1 + '/varMetal/various/cabasa_[1-6].wav', 2)
H('sleigh', P1 + '/varMetal/various/sleighbell*_hit_*.wav', 3)
H('tamb', VSCO + '/Miscellania Raw/Misc 2/tamb3_[1-8].wav', 3)
H('tamb_dn', P1 + '/varWood/tambourine_[dD]own*.wav', 2)
H('tamb_up', P1 + '/varWood/tambourine_up*.wav', 2)
H('slapstick', VI + '/Slapstick/slapstick_rr*.wav', 1)
H('vibraslap', P1 + '/varWood/vibraslap*.wav', 2)
H('tri', VI + '/Triangles/Triangle1_Hit_*.wav', 2)
H('tri_mute', VI + '/Triangles/Triangle1_HitFM_*.wav', 2)
H('bongo_h', VM + '/Bongos/BongoH_Hit1_*.wav', 3)
H('bongo_l', VM + '/Bongos/BongoL_Hit1_*.wav', 3)
H('bongo_hm', VM + '/Bongos/BongoH_HitMuted1_*.wav', 3)
H('bongo_lm', VM + '/Bongos/BongoL_HitMuted2_*.wav', 3)
H('conga_n', P + '/Conga-HitN_*.wav', 3)
H('conga_tap', P + '/Conga-Tap1_*.wav', 1)
H('conga_m', VM + '/Conga/Conga_HitFM_*.wav', 2)
H('quinto_m', VM + '/Conga/Quinto_HitFM1_*.wav', 2)
H('tumba_n', P + '/Tumba-HitN_*.wav', 3)
H('quinto_n', P + '/Quinto-HitN_*.wav', 3)
H('snare', VM + '/Snare Drum, Modern 2/Snare3M_HitSN_*.wav', 4)
H('snare_rope', VM + '/Snare Drum, Rope Tension/Low/*_sn_*.wav', 3)
H('snare_hi', VM + '/Snare Drum, Rope Tension/Hi/*_sn_*.wav', 4)
H('snare_old', P1 + '/drums/snare/OldSnare/snare_[fmp]*.wav', 4)
H('snare1_ns', P1 + '/drums/snare/drum1/snare1_nosnare_*.wav', 5)
H('rimclick', P1 + '/drums/snare/drum1/snare1_click*.wav', 1)
H('snare_side', VM + '/Snare Drum, Rope Tension/RopeSnare_sidestick*.wav', 2)
H('agogo', VI + '/Agogo Bells/*.wav', 2)
H('guiro_h', VI + '/Guiro/Guiro_Hit*.wav', 1)
H('guiro_f', VI + '/Guiro/Guiro_Fast*.wav', 1)
H('finger_cym', VI + '/Finger Cymbals/*.wav', 1)
H('gong', VI + '/Gong 1/*.wav', 3)
H('tom_h', VM + '/Tom 1/Mallet/*.wav', 3)
H('tom_l', VM + '/Tom 2/Mallet/*.wav', 3)
H('cajon', VI + '/Cajon/Cajon_hit1*.wav', 3)


def kit(name, key, preset=0, vels=(40, 80, 120)):
    KIT[name] = functools.lru_cache(maxsize=None)(lambda: drumkit(key, preset, vels))


# サウンドフォントのブラシの組 (40)
kit('br_kick', 36, 40)
kit('br_tap', 38, 40)
kit('br_slap', 39, 40)
kit('br_swirl', 40, 40)
kit('br_hat', 42, 40)
kit('br_hatfoot', 44, 40)
kit('br_ride', 51, 40)
kit('ride', 51, 32)
kit('jz_kick', 36, 32)
kit('jz_snare', 38, 32)
kit('jz_hat', 42, 32)
kit('jz_hatfoot', 44, 32)
kit('jz_hatopen', 46, 32)
kit('clap', 39, 0)


def get(name):
    return KIT[name]()
