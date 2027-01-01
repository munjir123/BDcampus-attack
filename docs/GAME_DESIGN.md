# Game rules and numbers

These are the starting values. Admins can change them in the dashboard.

## Capturing a campus

Every campus has **defense power**. Attacks lower it. A hit that would take it to zero captures the campus,
if that attack can capture. Attacks that cannot capture leave 1 defense for the next one. A captured campus is protected for 14 seconds.
Defense recovers slowly after 14 quiet seconds.

You can attack campuses **linked** to yours. Surprise Mission reaches the whole map. Each campus you own
makes attacks 3% more expensive, which keeps large networks beatable.

```
damage = power × (0.6 + campus attack / 700) × bonus × (1 − resistance) × (1 − armor × (1 − ignored)) × 0.88…1.12
armor  = defense / (defense + 1500)
chance = base + 0.10 × log2(1.4 × attack / defense) − 0.3 × resistance, between 15% and 97%
```

## Attacks

| Attack | Cost | Power | Success | Cooldown | Captures | What it does |
|---|---|---|---|---|---|---|
| Cyber Strike | 15 energy | 90 | 88% | 6s | no | Cheap, fast and reliable. Wears defenses down but cannot capture. |
| Student Power | 75 coins, 18 energy | 98 | 80% | 10s | yes | Student units. Stronger for every campus you hold next to the target. |
| Tech Invasion | 95 coins, 20 energy | 170 | 76% | 13s | yes | Technology units that break defenses and take the campus. |
| Research Attack | 15 energy, 50 research | 128 | 82% | 17s | no | Ignores most armor and halts the campus income for 30 seconds. Cannot capture. |
| AI Attack | 75 coins, 25 energy, 25 research | 188 | 75% | 20s | yes | Learns its target: +15% power per consecutive hit, up to three. |
| Knowledge Bomb | 34 energy, 40 research | 270 | 66% | 36s | no | Heavy defense damage and strips one active defense. Cannot capture. |
| Surprise Mission | 90 coins, 30 energy, 25 research | 270 | 95% | 60s | yes | Hits any campus on the map, if you answer a timed challenge correctly. |
| Mega Attack | 330 coins, 68 energy, 110 research | 660 | 84% | 155s | yes | Enormous strike that also splashes onto every hostile campus beside the target. |

## Defenses

Each has five levels. Raising a level applies to all your campuses for that match. Two can be active on a
campus at once, or three with a level 3 Cybersecurity Center.

| Defense | Cost | Lasts | Cooldown | What it does |
|---|---|---|---|---|
| Cyber Shield | 60 coins, 10 energy | 70s | 12s | Blocks Cyber Strikes and blunts Research Attacks. |
| Student Defense | 70 coins, 8 energy | 65s | 12s | Volunteers who hold the gates against unit attacks. |
| AI Firewall | 90 coins, 14 energy | 65s | 18s | Counters AI Attacks and Tech Invasions. |
| Research Defense | 8 energy, 45 research | 80s | 18s | Paid in research. Counters Research Attacks and Knowledge Bombs. |
| Knowledge Wall | 80 coins, 30 research | 95s | 20s | Long-lasting wall against Knowledge Bombs and Surprise Missions. |
| Energy Barrier | 40 coins, 36 energy | 50s | 30s | A large damage buffer against everything, especially Mega Attacks. |
| Emergency Protection | 190 coins, 50 energy, 50 research | 16s | 150s | The campus cannot be attacked at all for a few seconds. |

## Campus upgrades

Five levels each, and the price rises with each level. Buildings stay when a campus changes hands.

| Upgrade | Base cost | Effect |
|---|---|---|
| Research Center | 150 coins | Main source of research points. |
| Technology Lab | 170 coins, 20 research | Raises attack power. |
| Innovation Center | 180 coins, 10 research | Main source of coins. |
| AI Laboratory | 220 coins, 60 research | The strongest attack upgrade, and the most research-hungry. |
| Digital Library | 130 coins, 10 research | Adds research, defense and XP. |
| Student Community | 120 coins | Adds reputation, coins and defense. |
| Cybersecurity Center | 170 coins, 20 research | Raises defense power and resistance to every attack. Level 3 opens a third defense slot. |
| Campus Energy Center | 160 coins, 10 research | Produces energy and raises your energy limit. |

Mega Attack is unavailable for the first 75 seconds of a match.

## Resources

| Resource | In a match | In your account |
|---|---|---|
| Coins | Most attacks, defenses and upgrades | Items |
| Energy | Every attack; refills up to a limit | Items |
| Research | Advanced attacks, upgrades and defense levels | Items |
| Reputation | Raises coin and research income, up to 25% | Shown on your profile |
| XP | – | Levels |

A match starts with 450 coins, 120 energy and 120 research. Your account earns from matches, daily
rewards (a seven-day cycle), missions, badges and levels.

## AI difficulty

| Level | Thinks every | Income |
|---|---|---|
| Easy | 9 s | 60% |
| Normal | 5.5 s | 85% |
| Hard | 3.2 s | 100% |
| Elite | 2 s | 120% |

## Leaderboards

Overall points are attack score + defense score + 50 per capture + 200 per win. Other boards rank
captures, attack, defense and the strongest single campus. Each can be filtered by week, month or all
time, and by division. Weeks start on Saturday, Bangladesh time.
