# SIXER Answer Pool Audit & Source Ledger

> Spoiler-free structural ledger. Individual answer keys and player facts remain obfuscated (anti-spoiler ChaCha20 + HMAC-SHA256 + gzip packing) inside `public/data/sixer.dat` and gitignored under `data-src/`.

## Dataset Summary
- **Verified Through:** 2026-12
- **Entities:** 960 (123 international/franchise grounds with normalized city metadata)
- **Question Prompts:** 215 (57 `closed-complete`, 158 `open-curated`)
- **Curated Daily Overs:** 60 ISO date schedules

## Classification Policy
- **`closed-complete`**: Exhaustive enumerable cricket record or tournament set verified through `2026-12` (never uses vague "notable" phrasing). Checked at build time against entity statistical predicates and subset rules.
- **`open-curated`**: Broad historical or thematic category where an unbounded universe is impractical; prompt explicitly indicates curated scope (`notable ...`) and expands continuously via player reports.

## Cross-Pool & Predicate Validation Rules
- **Subset Implication Rules:** 14 enforced subset checks (e.g. 500+ Test wkts -> 400+ Test wkts, Test 10k & 100-in-100th -> 100+ Tests, IPL Title Coaches -> IPL Head Coaches, India Test Venues -> Indian Intl Grounds).
- **Entity Attribute Predicates:** 5 enforced build-time statistical consistency rules (`testMatches`, `testWickets`, `isPace`, `iplWickets`).

## Complete Prompt Inventory

| Question ID | Category | Difficulty | Classification | Pool Size | Verified Through | Source |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| `q_100_in_100th_test` | Records & Tournaments | hard | `closed-complete` | 11 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_100_t20i_wickets` | Players | medium | `open-curated` | 26 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_100_test_catches` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_100_tests` | Players | easy | `closed-complete` | 84 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_1000_odi_runs_year` | Records & Tournaments | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_1000_test_runs_year` | Records & Tournaments | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_115_plus_ipl` | Records & Tournaments | easy | `open-curated` | 21 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_15_test_five_fors` | Records & Tournaments | hard | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_150_in_world_cup` | Records & Tournaments | medium | `open-curated` | 18 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_150_ipl_sixes` | Records & Tournaments | medium | `open-curated` | 17 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_175_plus_odi` | Records & Tournaments | easy | `open-curated` | 39 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_180_test_wk_dismissals` | Records & Tournaments | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_1800s_test_grounds` | Grounds | hard | `open-curated` | 10 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_1992_wc_teams` | Teams | medium | `closed-complete` | 9 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_1999_odi_wc_venues` | Grounds | medium | `open-curated` | 12 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_20_odi_hundreds` | Players | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_2007_t20_wc_teams` | Teams | medium | `closed-complete` | 12 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2011_odi_wc_teams` | Teams | medium | `closed-complete` | 14 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2011_odi_wc_venues` | Grounds | medium | `open-curated` | 13 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2015_odi_wc_teams` | Teams | medium | `closed-complete` | 14 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2019_odi_wc_venues` | Grounds | medium | `open-curated` | 11 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2023_odi_wc_teams` | Teams | easy | `closed-complete` | 10 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2023_odi_wc_venues` | Grounds | easy | `closed-complete` | 10 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_2024_t20_wc_venues` | Grounds | medium | `closed-complete` | 9 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_3_plus_ipl_teams` | Players | medium | `open-curated` | 29 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_30_test_hundreds` | Players | medium | `open-curated` | 17 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_300_odi_matches` | Records & Tournaments | hard | `closed-complete` | 22 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_300_odi_wickets` | Players | medium | `closed-complete` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_3000_t20i_runs` | Players | medium | `open-curated` | 16 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_400_test_runs_match` | Records & Tournaments | medium | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_400_test_runs_series_600` | Records & Tournaments | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_400_test_wickets` | Players | easy | `closed-complete` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_4000_runs_200_wickets_intl` | Records & Tournaments | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_440_intl_matches` | Records & Tournaments | hard | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_45_intl_centuries` | Records & Tournaments | easy | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_500_run_wc_editions` | Records & Tournaments | medium | `open-curated` | 17 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_500_test_wickets` | Players | easy | `closed-complete` | 9 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_5000_odi_runs_100_wickets` | Records & Tournaments | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_5000_t20_runs` | Players | easy | `open-curated` | 17 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_all_formats_centurions` | Players | hard | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_all_rounders_300w_3000r` | Players | easy | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_ashes_centurions` | Records & Tournaments | hard | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_ashes_player_series` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_ashes_venues` | Grounds | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_asia_cup_teams` | Teams | easy | `closed-complete` | 9 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_associate_europe_americas` | Teams | hard | `open-curated` | 11 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_associate_nations` | Teams | hard | `open-curated` | 24 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_associate_teams_odi_wc` | Teams | hard | `open-curated` | 13 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_associate_wc_players` | Players | hard | `open-curated` | 14 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_aus_men_coaches` | Coaches | medium | `open-curated` | 8 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_aus_nz_grounds` | Grounds | easy | `open-curated` | 20 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_aus_sa_wi_grounds` | Grounds | easy | `open-curated` | 26 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_aus_test_captains` | Players | easy | `open-curated` | 29 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_aus_wc_2023_squad` | Players | easy | `closed-complete` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_aus_wc_winners` | Records & Tournaments | medium | `closed-complete` | 64 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_aus_womens_legends` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_bbl_captains` | Players | hard | `open-curated` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_bbl_champions` | Teams | hard | `closed-complete` | 7 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_bbl_home_grounds` | Grounds | hard | `open-curated` | 10 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_bbl_teams` | Teams | easy | `closed-complete` | 8 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_border_gavaskar_5_wicket_hauls` | Records & Tournaments | hard | `open-curated` | 21 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_border_gavaskar_centurions` | Records & Tournaments | hard | `open-curated` | 28 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_brothers_in_cricket` | Players | medium | `open-curated` | 19 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_capital_city_grounds` | Grounds | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_captains_who_coached_ipl` | Coaches | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_carried_bat_test` | Records & Tournaments | medium | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_century_and_5for_same_test` | Records & Tournaments | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_champions_trophy_centurions` | Records & Tournaments | hard | `open-curated` | 29 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_champions_trophy_winners` | Records & Tournaments | easy | `closed-complete` | 7 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_coach_100_intl_matches` | Coaches | hard | `open-curated` | 20 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_county_cricket_grounds` | Grounds | hard | `open-curated` | 15 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_csk_players` | Players | easy | `open-curated` | 27 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ct_wtc_winning_captains` | Records & Tournaments | hard | `closed-complete` | 12 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_dc_players` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_eng_men_coaches` | Coaches | medium | `open-curated` | 9 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_eng_test_captains` | Players | easy | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_eng_wales_grounds` | Grounds | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_eng_womens_legends` | Players | hard | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_fast_bowlers_90mph` | Players | easy | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_fast_bowlers_test_300` | Players | easy | `closed-complete` | 32 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_fastest_odi_hundreds` | Records & Tournaments | easy | `open-curated` | 12 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_fastest_test_centuries` | Records & Tournaments | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_full_member_teams` | Teams | easy | `closed-complete` | 12 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_hundred_teams` | Teams | medium | `closed-complete` | 8 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_icc_cricketer_of_year` | Records & Tournaments | easy | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_icc_hall_of_fame` | Records & Tournaments | hard | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_india_men_coaches` | Coaches | easy | `open-curated` | 17 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_india_test_venues` | Grounds | easy | `open-curated` | 25 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_indian_21c_test_venues` | Grounds | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_indian_odi_t20_grounds` | Grounds | easy | `open-curated` | 29 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_indian_openers` | Players | easy | `open-curated` | 20 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_indian_t20wc_2007` | Players | easy | `closed-complete` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_indian_t20wc_2024` | Players | easy | `closed-complete` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_indian_test_captains` | Players | easy | `open-curated` | 38 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_indian_wc_squad_2011` | Players | easy | `closed-complete` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_indian_womens_stars` | Players | easy | `open-curated` | 21 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_intl_coaches` | Coaches | hard | `open-curated` | 35 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_ipl_4000_runs` | Players | easy | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_600_run_seasons` | Records & Tournaments | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_captains` | Players | easy | `open-curated` | 17 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_champions_teams` | Records & Tournaments | easy | `closed-complete` | 8 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_early_centurions` | Players | hard | `open-curated` | 12 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_final_losing_captains` | Records & Tournaments | hard | `closed-complete` | 14 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_final_motm` | Records & Tournaments | easy | `closed-complete` | 18 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_final_venues` | Grounds | easy | `open-curated` | 9 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_finalists` | Records & Tournaments | easy | `closed-complete` | 11 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_five_wicket_hauls` | Records & Tournaments | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_franchises` | Teams | easy | `closed-complete` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_hat_trick` | Records & Tournaments | medium | `closed-complete` | 19 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_head_coaches` | Coaches | easy | `open-curated` | 26 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_home_grounds` | Grounds | easy | `open-curated` | 22 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_multiple_centuries` | Records & Tournaments | medium | `open-curated` | 18 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_mvp_winners` | Players | hard | `closed-complete` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_orange_cap` | Records & Tournaments | easy | `closed-complete` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_purple_cap` | Records & Tournaments | easy | `closed-complete` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_spinners` | Players | easy | `closed-complete` | 30 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_teams_never_won` | Teams | medium | `closed-complete` | 7 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_teams_with_trophy_or_city` | Teams | easy | `open-curated` | 9 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ipl_title_winning_coaches` | Coaches | hard | `closed-complete` | 11 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_ireland_zim_na_grounds` | Grounds | medium | `open-curated` | 9 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_kkr_players` | Players | easy | `open-curated` | 27 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_knighted_cricketers` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_left_arm_fast_bowlers` | Players | easy | `open-curated` | 33 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_left_arm_orthodox` | Players | medium | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_left_arm_wrist_spin` | Players | hard | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_left_handed_openers` | Players | easy | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_leg_spinners` | Players | easy | `open-curated` | 24 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_lords_honours_board` | Records & Tournaments | hard | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_mcg_boxing_day_honours` | Records & Tournaments | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_mens_t20_wc_2024_teams` | Teams | easy | `closed-complete` | 20 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_mi_players` | Players | easy | `open-curated` | 17 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_modern_wicketkeepers` | Players | easy | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_multi_national_head_coaches` | Coaches | hard | `open-curated` | 15 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_neutral_test_venues` | Grounds | hard | `open-curated` | 10 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_no1_test_batters` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_no1_test_bowlers` | Players | hard | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_non_big3_300_test_wickets` | Players | hard | `closed-complete` | 21 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_non_test_2024_t20_wc` | Teams | hard | `closed-complete` | 9 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_nz_sl_pak_ban_grounds` | Grounds | hard | `open-curated` | 22 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_nz_test_captains` | Players | medium | `open-curated` | 12 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_odi_10k` | Players | easy | `closed-complete` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_odi_200` | Records & Tournaments | easy | `closed-complete` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_odi_400_plus_grounds` | Grounds | hard | `open-curated` | 17 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_odi_6_wicket_hauls` | Records & Tournaments | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_odi_double_century_grounds` | Grounds | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_odi_hat_tricks` | Records & Tournaments | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_odi_wc_centuries_3_plus` | Records & Tournaments | medium | `open-curated` | 18 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_odi_wc_final_motm` | Records & Tournaments | easy | `closed-complete` | 22 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_odi_wc_winning_nations` | Records & Tournaments | easy | `closed-complete` | 7 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_off_spinners` | Players | easy | `open-curated` | 19 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_pak_men_coaches` | Coaches | medium | `open-curated` | 13 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_pak_test_captains` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_pak_uae_grounds` | Grounds | easy | `open-curated` | 10 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_pbks_players` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_pink_ball_test_venues` | Grounds | medium | `open-curated` | 14 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_psl_captains` | Players | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_psl_cpl_champions` | Teams | hard | `open-curated` | 12 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_psl_sa20_teams` | Teams | medium | `open-curated` | 12 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_rcb_players` | Players | easy | `open-curated` | 17 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_rr_players` | Players | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_sa_test_captains` | Players | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_sa_zim_afg_coaches` | Coaches | hard | `open-curated` | 14 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_six_sixes` | Records & Tournaments | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_sl_ban_wi_nz_coaches` | Coaches | hard | `open-curated` | 15 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_sl_test_captains` | Players | medium | `open-curated` | 11 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_south_africa_grounds` | Grounds | easy | `open-curated` | 10 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_srh_players` | Players | medium | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_sri_lanka_bangladesh_grounds` | Grounds | medium | `open-curated` | 12 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_sub_17_ball_t20_fifties` | Records & Tournaments | medium | `open-curated` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20_wc_2021_2022_teams` | Teams | easy | `closed-complete` | 8 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20_wc_final_grounds` | Grounds | easy | `closed-complete` | 11 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20_wc_final_motm` | Records & Tournaments | easy | `closed-complete` | 18 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20_wc_winning_nations` | Records & Tournaments | easy | `closed-complete` | 7 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20i_5_wicket_hauls` | Records & Tournaments | medium | `open-curated` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20i_centurions` | Players | medium | `open-curated` | 15 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_t20i_hat_tricks` | Records & Tournaments | medium | `open-curated` | 14 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_test_10_match_spinners` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_100_on_debut` | Records & Tournaments | medium | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_10k` | Players | medium | `closed-complete` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_15_wickets_match` | Records & Tournaments | medium | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_250_as_captain` | Players | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_300` | Players | medium | `closed-complete` | 29 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_test_4th_innings_centuries` | Records & Tournaments | hard | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_50_avg_5000_runs` | Players | hard | `open-curated` | 20 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_9_wickets_innings` | Records & Tournaments | medium | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_double_centurions` | Players | medium | `open-curated` | 17 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_five_for_debut` | Players | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_grounds_named_after_people` | Grounds | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_test_hat_trick` | Records & Tournaments | hard | `open-curated` | 31 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_triple_century_grounds` | Grounds | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_test_twin_centuries` | Records & Tournaments | medium | `open-curated` | 19 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_test_venues_outside_big3` | Grounds | medium | `open-curated` | 14 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_test_wk_150_plus` | Players | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_two_countries_intl` | Players | hard | `open-curated` | 13 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_wc_30_wickets` | Records & Tournaments | easy | `closed-complete` | 31 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_5_wicket_hauls` | Records & Tournaments | hard | `open-curated` | 16 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_captains` | Records & Tournaments | medium | `open-curated` | 30 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_final_grounds_odi` | Grounds | easy | `closed-complete` | 16 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_hat_tricks_all` | Records & Tournaments | hard | `open-curated` | 13 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_player_of_tournament` | Records & Tournaments | hard | `open-curated` | 25 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wc_winning_coaches` | Coaches | easy | `closed-complete` | 32 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_west_indies_grounds` | Grounds | easy | `open-curated` | 10 | 2026-12 | ESPNcricinfo Grounds Directory & ICC Match Archives |
| `q_wi_test_captains` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_wk_captains` | Players | hard | `open-curated` | 31 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_women_wc_winning_captains` | Records & Tournaments | medium | `open-curated` | 13 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_womens_national_coaches` | Coaches | medium | `open-curated` | 17 | 2026-12 | ICC Member Board Appointments & ESPNcricinfo Profiles |
| `q_womens_odi_100_wickets` | Players | medium | `open-curated` | 15 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_womens_odi_3000_runs` | Players | medium | `open-curated` | 18 | 2026-12 | ESPNcricinfo Statsguru & Official International Cricket Records |
| `q_womens_odi_wc_2022_teams` | Teams | hard | `closed-complete` | 8 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_womens_t20_wc_2024_teams` | Teams | hard | `closed-complete` | 10 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_world_cup_final_centurions` | Players | easy | `open-curated` | 17 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |
| `q_wpl_bbl_psl_coaches` | Coaches | hard | `open-curated` | 16 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_wpl_finalists_players` | Records & Tournaments | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_wpl_wbbl_captains` | Players | hard | `open-curated` | 14 | 2026-12 | ESPNcricinfo & Official Franchise League Records |
| `q_wtc_nations` | Teams | medium | `closed-complete` | 9 | 2026-12 | ICC Official Tournament Archives & ESPNcricinfo Statsguru |

