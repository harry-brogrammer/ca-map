# Vendored code (do not edit here)

Copies of the caMap source repo (`pipeline/` and `server/`), refreshed by `../../sync_from_source.py`.

| here | source | notes |
|---|---|---|
| `p3_gates/{__init__,context,status,textutil,paths,seed}.py` | `pipeline/p3_gates/` | verbatim |
| `p4_bulletins/{__init__,common,parsers,fetchers,http,build}.py` | `pipeline/p4_bulletins/` | verbatim |
| `p5_tide/harmonic.py` | `pipeline/p5_tide/harmonic.py` | verbatim |
| `p5_tide/predict.py` | `pipeline/p5_tide/{transfer,io}.py` | prediction functions only (verbatim bodies) |
| `camap_server/{legal,levels,textnorm,gates}.py` | `server/camap_server/` | verbatim |
| `camap_server/config.py` | `server/camap_server/config.py` | constants only |

Behaviour changes (robots.txt, network budget, temp data root) live in `song_refresh/bulletins.py`, never here.
