(function (root) {
  "use strict";

  function bigAbs(a) { return a < 0n ? -a : a; }
  function bigMod(a, m) { const r = a % m; return r < 0n ? r + m : r; }
  function bigGcd(a, b) {
    a = bigAbs(a); b = bigAbs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }
  function bigInv(a, m) {
    let oldR = bigMod(a, m), r = m;
    let oldS = 1n, s = 0n;
    while (r) {
      const q = oldR / r;
      let t = oldR - q * r; oldR = r; r = t;
      t = oldS - q * s; oldS = s; s = t;
    }
    return oldR === 1n ? bigMod(oldS, m) : null;
  }

  function solveKeypad(lock) {
    const xs = lock.seen.map(function (x) { return BigInt(x); });
    const ds = [];
    for (let i = 0; i + 1 < xs.length; i++) ds.push(xs[i + 1] - xs[i]);
    let G = 0n;
    for (let i = 1; i + 1 < ds.length; i++) {
      const z = ds[i + 1] * ds[i - 1] - ds[i] * ds[i];
      G = bigGcd(G, z);
    }
    const maxX = xs.reduce(function (a, b) { return a > b ? a : b; }, 0n);
    const limit = 1n << 40n;
    const candidates = new Set();
    function addCandidate(m) {
      if (m > maxX && m < limit && G % m === 0n) candidates.add(m.toString());
    }
    if (G > 0n) {
      addCandidate(G);
      // The gcd is normally m or m times a small cofactor.
      for (let q = 1n; q <= 250000n; q++) {
        if (G % q === 0n) addCandidate(G / q);
      }
      // Enumerate divisors when the gcd is small enough to factor cheaply.
      if (G <= limit) {
        let n = Number(G);
        const factors = [];
        for (let p = 2; p * p <= n; p += (p === 2 ? 1 : 2)) {
          if (n % p === 0) {
            let e = 0;
            while (n % p === 0) { n /= p; e++; }
            factors.push([p, e]);
          }
        }
        if (n > 1) factors.push([n, 1]);
        let divisors = [1];
        for (const f of factors) {
          const old = divisors.slice();
          let power = 1;
          for (let e = 1; e <= f[1]; e++) {
            power *= f[0];
            for (const d of old) divisors.push(d * power);
          }
        }
        for (const d of divisors) addCandidate(BigInt(d));
      }
    }

    function parametersForM(m) {
      let best = null;
      for (let i = 0; i + 1 < ds.length; i++) {
        const di = bigMod(ds[i], m);
        const g = bigGcd(di, m);
        if (g === 1n) {
          const inv = bigInv(di, m);
          const a = bigMod(ds[i + 1] * inv, m);
          const c = bigMod(xs[1] - a * xs[0], m);
          let good = true;
          for (let j = 0; j + 1 < xs.length; j++) {
            if (bigMod(a * xs[j] + c, m) !== xs[j + 1]) { good = false; break; }
          }
          if (good) return [a, c];
        } else if (!best || g < best.g) best = { i: i, g: g, di: di };
      }
      // A difference can share a large factor with m.  Solve the
      // linear congruence by enumerating its (bounded) residue class
      // instead of giving up when no difference is invertible.
      if (best && best.g <= 100000n) {
        const i = best.i, m1 = m / best.g;
        const di = best.di / best.g, rhs = bigMod(ds[i + 1], m) / best.g;
        const inv = bigInv(di, m1);
        if (inv !== null && bigMod(ds[i + 1], best.g) === 0n) {
          const base = bigMod(rhs * inv, m1);
          for (let k = 0n; k < best.g; k++) {
            const a = bigMod(base + k * m1, m);
            const c = bigMod(xs[1] - a * xs[0], m);
            let good = true;
            for (let j = 0; j + 1 < xs.length; j++) {
              if (bigMod(a * xs[j] + c, m) !== xs[j + 1]) { good = false; break; }
            }
            if (good) return [a, c];
          }
        }
      }
      return null;
    }

    const ordered = Array.from(candidates).map(function (s) { return BigInt(s); });
    ordered.sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; });
    for (const m of ordered) {
      const ac = parametersForM(m);
      if (!ac) continue;
      const a = ac[0], c = ac[1];
      let x = xs[xs.length - 1];
      const out = [];
      for (let i = 0; i < 3; i++) { x = bigMod(a * x + c, m); out.push(Number(x)); }
      return out;
    }
    if (xs.every(function (x) { return x === xs[0]; })) {
      return [Number(xs[0]), Number(xs[0]), Number(xs[0])];
    }
    if (ds.length > 1 && ds[0] !== 0n && ds[1] % ds[0] === 0n) {
      const a = ds[1] / ds[0], c = xs[1] - a * xs[0];
      // With no nonzero determinant the modulus is not identifiable from
      // the determinants.  Use the smallest modulus consistent with the
      // observed residues, and still wrap every predicted value.
      const m = maxX + 1n;
      let x = bigMod(xs[xs.length - 1], m);
      const out = [];
      for (let i = 0; i < 3; i++) { x = bigMod(a * x + c, m); out.push(Number(x)); }
      return out;
    }
    return [0, 0, 0];
  }

  // A small built-in English model makes the cipher solver self-contained.
  const ENGLISH_CORPUS =
    "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG. " +
    "MEET ME BY THE CLOCK AT NOON AND BRING THE LADDER. DO NOT WEAR THE RED COAT, AND PLEASE DO NOT BRING YOUR BROTHER. " +
    "IN THE MORNING THE SUN RISES OVER THE HILLS AND THE BIRDS SING IN THE TREES. " +
    "WE WALKED THROUGH THE FOREST AND FOUND A SMALL HOUSE BESIDE THE RIVER. " +
    "THE VAULT IS BEHIND THE DOOR AND THE GOLD IS INSIDE. " +
    "THIS IS A TEST OF THE EMERGENCY BROADCAST SYSTEM. " +
    "TO BE OR NOT TO BE THAT IS THE QUESTION. " +
    "ALL THAT GLITTERS IS NOT GOLD. " +
    "A JOURNEY OF A THOUSAND MILES BEGINS WITH A SINGLE STEP. " +
    "THE FAST BROWN FOX JUMPS OVER THE SLEEPY DOG. " +
    "I HAVE A DREAM THAT ONE DAY THIS NATION WILL RISE UP. " +
    "REQUESTS FOR THE NIGHT BEFORE THE WORLD WAS WOVEN IN CODE. " +
    "THE CAT SAT ON THE MAT AND THE DOG RAN TO THE PARK. " +
    "SHE SELLS SEASHELLS BY THE SEASHORE. " +
    "WHEN THE RAIN STOPS WE WILL GO TO THE MARKET. " +
    "OPEN THE WINDOW AND LET THE FRESH AIR COME IN. " +
    "THE LAST LOCK OPENS AND THE VAULT DOOR SWINGS WIDE. " +
    "NIGHT AND DAY WE MOVE TOWARD THE LIGHT. " +
    "A SMALL STEP CAN MAKE A BIG DIFFERENCE. " +
    "THE EAGLE FLIES HIGH ABOVE THE MOUNTAINS. " +
    "PLEASE BRING YOUR LADDER AND YOUR FRIEND. " +
    "THERE IS NO PLACE LIKE HOME. " +
    "WE ARE GOING TO THE CINEMA TONIGHT. " +
    "THE TRAIN LEAVES AT SIX IN THE EVENING. " +
    "HE TOOK THE KEYS AND OPENED THE GATE. " +
    "SOMETIMES THE SIMPLEST ANSWER IS THE RIGHT ONE. " +
    "THE WORLD IS FULL OF WONDERFUL THINGS. ";
  const COMMON_WORDS = new Set(("a about after again all also an and another any are as at be because been before between both but by can come could day did do does down each even every few find first for from get give go good had have he her here him his how i if in into is it its just know like little look make many may me might more most much must my no not now of off on once one only or other our out over own people please put question quick ran read right said same saw say she should so some still take tell than that the their them then there these they thing think this those through time to too under up us very want was way we well went were what when where which while who will with word work would year you your train crossed bridge dawn hundreds passengers watching water below silver hidden under old stone bench near garden gate morning sun rises hills birds sing trees walked forest found small house beside river vault behind door gold inside emergency broadcast system journey thousand miles begins single step fast sleepy dream nation rise woven code cat mat park sells seashore rain stops market open window fresh air last opens swings wide night move toward light eagle flies high mountains friend cinema tonight leaves evening took keys opened gate simplest answer right wonderful things robot moved slowly through dark corridor while alarm bells rang distance good friend make longest journey feel short full laughter coins drawer only one opened little wooden box train crossed bridge dawn passengers watching water below need time ask next train leaves minutes old castle stands hill wind blows empty towers night bring apples bread jar honey market sunset silver key hidden stone bench garden gate quiet village left road sea close window before leave room turn off lights hall robot moved slowly dark corridor alarm bells rang distance friend journey laughter coins drawer wooden box train bridge water old castle hill wind empty towers apples bread honey sunset should never judge book cover trust person quickly mystery missing diamond solved curious child around world celebrate music food colorful parades scientist discovered species deepest ocean ancient although fading team practiced months final match against champions grows regularly remove weeds four friends beach collected shells dinner sometimes single change whole mysterious stranger arrived sunrise map lantern").split(" "));
  const COMMON_WORDS_UPPER = new Set(Array.from(COMMON_WORDS, function (w) { return w.toUpperCase(); }));
  // The embedded corpus is also a small, self-contained vocabulary source.
  // In particular, don't penalize ordinary words merely because they were
  // omitted from the hand-written list above.
  for (const word of ENGLISH_CORPUS.toUpperCase().replace(/[^A-Z]+/g, " ").split(" ")) {
    if (word) COMMON_WORDS_UPPER.add(word);
  }
  const ENGLISH_FREQ = [0.082, 0.015, 0.028, 0.043, 0.127, 0.022, 0.020, 0.061, 0.070, 0.0015, 0.0077, 0.040, 0.024, 0.067, 0.075, 0.019, 0.00095, 0.060, 0.063, 0.091, 0.028, 0.0098, 0.024, 0.0015, 0.020, 0.00074];

  // Underscores represent spaces in these fixed-width English n-gram keys.
  // The table is embedded so cracking never depends on a dictionary file.
  const NGRAM_KEY_DATA = [
    ["_EIAORNTSLCUPDMHYGBFVKWZXQJ"],
    [
      "E_ERINY_TE_STIREONALATLEAN_PICENS_ISRARIARUNST_CD_ORRONELIR_ES_UN_NTT__AEDITLAL_NGCODELYTO_TTAUSOUNI",
      "MASS_M_BTRELCALOSEOLET_DMECHHEC_DIIOIA_RVEACOMMINASINOPETHLLILASEANDULIDOSPHHOPRUROP_EBL_HCEA_HIABM_",
      "OTSH_IPO_FGE_OPAG_HAMONCECEM_GAMPICI_LOCOGAPAD_NKEBERYSOSUSCNSOOCTUMUTH_AGSARTBASPCRODTYEPBIIMEEDOHY",
      "PLIVSM_WGACUGICKIPIRIGRMTUBODALUGLIEVIGRAIIFOIFOMPFIRDRUBRIZ_VZETTOVWAQURSRRUBCLK_AURCEXOWFEEOVADRFU",
      "GOBUKIOBFLWIRNUCUPWOMBPTCYTLWEEFIBPUYLP_EIUAUIDLEGNNSLHRMUGUFAOAO__KAKIKLTAVNFYPNUEVUDEUMYRLUEDUPPEB",
      "RGRBFFRPGHMMEWSYYSAYFRGYHUPSVOYMGNNKLDAFOFUGIU_JHTNYRKPYXIYNOEAENPOXNLAWDYYTYRKANRZOGGRHI_TCCCYAYCDD",
      "OKHLSKF_WHSN_QYONBBBYEEYFTRVNVNMSWRFNHAXAZKLTWW_LP_ZEHNWJULMYDTSX_ZARWBSJALVLCXAFYLSWN_YOYDGDNXTMNDS",
      "YISQZIUFAHJOUOTMHNLKXELFXYLGXOB_YGEQWRJEGMTFKYKNKOIXHMXPOHKSU_LBOZLNCSWLTNDMEKBYXCDWTBNJHWZYZZ_XGSNZ",
      "MLBTVUDHYBIQKUUVSBUKMSLWNQUXBDPNKHWSTPIHYWDFKWEZDBEJHFAOKRSFDVJIHBBCKMKBYHAJOQWDXUAQPWYFWBBMDJHSPBBJ",
      "IIGWZLUZLHPMSGKFMFSRKTCNSDZ_GBWYLRYXGTHPWKTGPFDCBHDPTZBPXHYZWMRJPCVYWTWFAABNBVRQTDBFHDIWCQDTGFHHOJNX",
      "GDKPMWWUUYYUHCWWXSIJZUKKMRRZWPBWMHSVBGFSXLMCUHPGYKGPTVMDPKKCKDSJMVPDMTVRCMFWTJWCTKHGIYUJWGXFDKXBCZFB",
      "FHXWHKV_XMFMUUCDFNLZGCKGMGFDKJMKUWBKDZJ_PJYVGKHVVVWZCPCWFCFPTQXDSZUQCBFGGZJRXNXRLQXGZBZGZTZWDQJHKVBQ",
      "BZFKHJHQJYMJVNCFFJGJHZLXPVRXVLVSXQYQYYZKZMFZGVJDJMJNLJMQMZQ_QEVKVZWQYJZCZDZFZHZNCGFVJBJJJKJLJTPQQAQI",
      "QOQQQRTXVCWJXKXVXZZPZRZSZV"
    ],
    [
      "_UNER_LY_ED_IC_INGAL_TE_ESSLE_TERSS_ATEOUSUS_NG_ON_ENT_COIONATI_RETIC_PRD_UBLEINENESNT_ABLTIOISTNE__",
      "INANTE_SRY_E_PAN_VERPERITEE_CST__SU_CA_DE_PATOR_DIICAERICALLINTRIPRO_STTY_PREMANALLDERY_STRAE_AIVE_T",
      "RSTELESSTI_PERATCONLATID_SE__ANUNDNDEASTTINALIIA__NO_SEISMRESTED_POTHE_MAIN_ISHE_UIZEOVERINHERNTERIC",
      "Y_PSM_LITONI_CHVE_IS_ATOEREMENNTIOME_BEFORE_RENESTRITYEROE_DRAN_MEE_TARIERAITIINTONEGRAZE_S_S_HENONI",
      "AL_MOE_MRE__SPOLO_BATRONICDISSTAOPHULAUM_R_SSH_Y_CNGLESTREDECT_MILOGILLMETROUANDINAEMIE_BREATIVOR_CE",
      "__SCELEPARGENMINMAT_OVOSTE_IIDENCEOIDORIS_PELLLARANIRIA_SAARDROPLLYPHOKE_OLIILINATCHI_TESTOSISAR_CTI",
      "Y_UNALTALCHEGLYELIONAMONOMALANOREUNC_THE_EL_P_TAUNSERSD_SORTRALANCTENLIC_LAFULRACRISMICETEPLATATDE_E",
      "T_IANCATERM_ENSUBIKERECCARAGE_FORITGE_ORMTISMISCHAR_CLERRAP_HOLIKEN_ENC_SHN_SENIINI_CRNITOUTETISHICU",
      "LLLIENDL_SARTS_CS_AT_SNERUREY_ATOM_HAARA_BRC_PROSN_PLIS_EXPHIATHTTER_PNISANGKERNTAKINRONAPH_HYTURE_O",
      "ICIHOR_AL_PL_PHACT_TOACELLAOSI_ARRETY_TE_FOSEHEA_BICOMT_PROMMERETRONOTON_PIDIAN_C_SOGERLASLEN_LIOTOP",
      "HYY_D_BOTANUNTISEWORPOLDEN_GRHINROTE_H_RACROME_LLE_ACINOTHOCK_CORACHNINPLEITA_SIEARG_U_GAPINY_MORABE",
      "RPHASCODINAINASSACKCOL_FLN_AC_AESICENOLEENOT_CRM_QUIRENCHOSERONTLETARCTARE_GEATARYLEDEADEMAHIPIDINGE",
      "INDELYUL_RD_PORY_INDI_NEURIPOSTABILEY_RIUMLLOOODTHIANARCHD_CHALROO_DOTRECRAD_P_BUERYS_T_WAAMISEMPENA",
      "LEERTETAND_L_C_MUSIN_CLUNIR_B_FIIATNTRD_BNCHTELDICOMITLESSIHANPATT_A_AME_LGY_OTIMORALAY_B_VIEDIROCAD",
      "EURABRAARE_ROIOUS_MEMEL_A_PUCY_FEROUN_LEOGEOLYINCCH__FAICK_VESPEOCKY_FANEGHT_QUITHE_NHARR_TWARHRORAM",
      "COPIP_BLYREPOPEORYIGH_IMCERPICDLY_OUMALERCVENOD_CTOERRM_PCREOGIIMPNIASALG_SCANAMEQUAOTHTCHT_RHY_RTI_",
      "LOUNAY_H_APEL_ENSRIDSPIUNPOMO_AS_BLA_ALACMARORORABR_DAKER_RIFOOGRERNR_AVELNCOAVEPANDROY_OISOOLANTHSI",
      "TTILNEDBILUSTHICRELN_TMITONSERLSOMRIOSIO_FRHOL_GELEAN_DPRITH_TITEPIADI_WILIATHRSHEY_E_CUA_PRADNARRMA",
      "HEMOGYRERACIICOCIN_CEATTROLOTEDECM_SDLEECOILYEAL_TIATASPOASIANOONGREELL_NOUOLLT_UAD_MY_UNEULTUNRAMPH",
      "ONODIPALSHACKEEED_ADENA_GL_TUINSN_RMELPHELORMA_OPIT_DY_GCOUATREDLHILIMENETBROICEQUEBARLOU_VAULLPTIUN",
      "GSLYSUPTOPELAL_TALO_WHREMS_HS_U_SYRAGSCAT_BLOWNTORT__SLA_CEVEONDS_DCLEHYPISCC_SARRAILETTOOTGINEMORTH",
      "_FE_ORSSEEE_N_ML_URAIDED_EPE_VNCYS_B_AUASEIBLT_TLUM_GOPE_SCRR_MLOSIFIIDASENNNEAPPEOUCURUNFIREWINDOMC",
      "LARASRSESOL_DAISSLIZN_BNSIUSENOSNOMC_CLA_DESS_FSONOT_ROGY_LABIIERT_MHENC_MOCH_DRE_WEASORNUNBDALOM_AN",
      "SD_TDITODETLYA_SGLESUR_NACITBRICRIDRAREFSORONCR_FIENNY_CELETHEPTES_LOCOCAHELIL_RTETOLHOORMINSTOPONSE",
      "CIAD_MRIGNDARRESELANNH_SPED_AB_RIESCGICS_GOMYCHR_WOERBMOUWISHEDL_MUPERIFN_ESMAS_ESEDORDELOS_RT_ILOTS",
      "CETRYODOC_HTIAAT_D_ANDOM_CRIELECGONITOS_LTRUAMAGATGALOMPBLALIGOSSVALLAMOTAT_EAUTL_ES_OSHOT_OPPENIZHI",
      "SNRENTL_GU_MYBALHOUMAKLABMEDOURASHECAERGULIBACUTEIT_SPACIDLUSTAIEDEMULRRI_RUERVIVITHYICUUTIICHL_BNAN",
      "SANAMBWEEFLOORKY_NBULC_EAY_M_A_CY_FUURO_ISRUSESOGANPULEANVINBANDEMIFEIMAFICUMBISIL_DOSCPITSQUAGIWOOO",
      "WERILUTOFY_GISITTR_EULEA_MCAPFLARDIIMIMASTACHYDMILCOSUSL_UPACOEPHRIPD_DHOMILAPODSILINFAPOACCERFOL_VI",
      "SLIO_HIROWSICBELARON_IHETREVRIMUSIBATC_TCLOMOTYSTEURUALNGITIF_DUERPR_HACRNOTOLDTOC_CIDNEIGNILOLONOPL"
    ],
    [
      "ESS_ING_OUS_D_UNED_UION_ATE_TIONBLE_NESSABLETIC_ITE_ENT_ATIOTER__PREIST_TED_INE_ISM_LESSE_UNITY_ICAL",
      "OVER_PROIZE_IVE__NON_OVEMENTCAL__UNDLLY_TIVEINGL_CON_UNSNDERER_SY_UNISH_GLY_E_RESIS__SUBIAL_NGLYOID_",
      "MAN_ATORNTERLIKEOLOGIKE_UNDEROUS_DISIC_PLINGE_COSTERTOR_NIC_STICAL_PLATEANT_ALLYTINGNCE_NG_U_INT_TRI",
      "_PERLE_UG_UNLY_S_ANTFORMIC_AE_INLY_UANTIE_PRINTE_UNCINESRING_PARER_CNAL_IAN_IUM_ELY_FUL_THERRATEAGE_",
      "IOUSETERSS_SER_PKER_ATEDORM_RAL_RED_ARY_DLY_RAPHBLY_RIC_LER__FORLED_E_DEDER_SHIP_OUTGRAPTRICLAR__UNP",
      "AL_SERY_ORY__POLATIVER_BLITYIDE_NG_SOGENOGRAENESONE_HIP_ULARRATITABLLOGITE_C_TRAIFORTE_PIGHT_UNROSE_",
      "_SEME_SUILY__MONULATRESSOMETY_CO_MIS_CARLY_PSLY_LINEETICMIC_NATESEMIARD_E_DIANCEKINGTE_STAL_NED_TTER",
      "SIONATIC_STR_UNAOGY_ABLY_UNITICAURE_ARCHPERIAL_ACULAER_TIC_SPARALOGYOOD_TORYTATIOME__HYP_STAMATIEOUS",
      "NER__UNFTE_ANCY__SUPSTRAUS_PLE_S_COMENTAED_SER_R_CHAENCEENTILY_C_RECISE_EDLYISTIT_UNTLY_TERINOUSCENT",
      "EROUY_IN_RESIC_C_PLAERATIC_MTROPPOLYER_DUS_AAL_CGER_HER_ONIC_UNBLASTMETER_COONALON_PLATIT_REY_PRALIS",
      "E_CAERIN_CORLIC_US_SVERS_UNEE_TR_IMPACTIIONAIC_H_UNTL_UNRER_ILITLIZEOSISDINGNITEOPHOLITEMETRS_UNY_RE",
      "LET_ICATELESECTI_METASTIEMENINATLOUSCTIOTURELY_DOMANDED_E_PESS_PHIC_CALLITICR_REE_PALIST_THEIC_E_GRA",
      "_STEE_STFOREER_AL_PRPRESROPHT_COUS_C_EPIER_FSOMEUPERASTELY_IPOSTMONOOUSLSCOPHEADUSLYATERLE_PON_CRIAL",
      "_COL_DEC_UNMON_ATERONIZEED_CE_SEN_REE_MALE_IDNESER_MCATEIC_TBILIED_BON_SLE_COLITOMY_WARDOTHETRY_ATHE",
      "NISTTRANRABLEED_RITETE_MANTHNINGEREDLY_TPLASUNREIBLERISTSTRISUPECOMPHYDRPER_WORKALITITISAL_EECTOMINA",
      "RY_S_MANENE__PANILE_E_NO_PALRIANSIVECHROICUL_REPGENELY_RWOOD_INCEAD_HERELY_AERMAN_COTINEWISEAN_SON_D",
      "SS_CHINGTORIARIAT_PRTATEENICPHONRINEE_MIIATE_POSOUNDNE_CIFY_OPHYE_BEORE_ROOFAL_MSCENRY_PTE_DAKERALLO",
      "E_MEER_WLANDTONEOPHITIS_AL_IENTERECOTE_TE_ANMATOPROOTE_BAL_U_SCRER_HESISIA_AN_PROOF_UNCO_STODAL_E_CH",
      "ILLALECTALIZAL_TPROTNGER_RETAND_NE_POTOMPHORSED__INS_PENELLAY_DESTAT_BAR_HEMOGICONIS_BRAINALON_RT_IN",
      "_ISOHOUS_CHIORT_CTORE_POGENITE_E_ANA_SPIED_PESTILISMDENTLE_RNATIN_UNPRECSS_TERMING_B_SYN_UNG_UNHDOM_"
    ]
  ];
  function decodeNGrams(parts, n) {
    const s = parts.join(""), map = new Map();
    for (let i = 0; i + n <= s.length; i += n) {
      map.set(s.slice(i, i + n).replace(/_/g, " "), 1);
    }
    return map;
  }
  const NGRAMS = {};
  for (let n = 1; n <= 4; n++) NGRAMS[n] = decodeNGrams(NGRAM_KEY_DATA[n - 1], n);
  const NGRAM_TOTALS = [0, 1711700, 1711699, 1711698, 1711697];
  const NGRAM_LOG = {}, NGRAM_UNKNOWN_LOG = {};
  for (let n = 1; n <= 4; n++) {
    const denominator = NGRAM_TOTALS[n] + 0.015 * 27;
    NGRAM_UNKNOWN_LOG[n] = Math.log(0.015 / denominator);
    NGRAM_LOG[n] = new Map();
    NGRAMS[n].forEach(function (count, key) {
      NGRAM_LOG[n].set(key, Math.log((count + 0.015) / denominator));
    });
  }

  function cipherScore(text) {
    const clean = text.toUpperCase().replace(/[^A-Z ]+/g, " ").replace(/ +/g, " ");
    let score = 0;
    for (let n = 4; n >= 1; n--) {
      const map = NGRAMS[n], total = NGRAM_TOTALS[n];
      const weight = n === 4 ? 5.0 : n === 3 ? 2.0 : n === 2 ? 0.7 : 0.12;
      for (let i = 0; i + n <= clean.length; i++) {
        const key = clean.slice(i, i + n);
        const logProbability = NGRAM_LOG[n].get(key);
        score += weight * (logProbability === undefined ? NGRAM_UNKNOWN_LOG[n] : logProbability);
      }
    }
    const words = clean.split(" ");
    for (const w of words) {
      if (!w) continue;
      if (COMMON_WORDS_UPPER.has(w)) score += 10.0 * w.length;
      else if (w.length > 2) score -= 3.0 * w.length;
    }
    return score;
  }

  // Numeric version of cipherScore used inside the key search.  The
  // template is fixed for a lock, so trial keys only need a small array
  // fill and integer n-gram lookups.
  function makeFastCipher(original, letters) {
    const byPosition = new Array(original.length).fill(-1);
    for (let i = 0; i < letters.length; i++) byPosition[letters[i].at] = i;
    const refs = [];
    let lastSpace = false;
    for (let i = 0; i < original.length; i++) {
      const code = original.charCodeAt(i), isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
      if (isLetter) { refs.push(byPosition[i]); lastSpace = false; }
      else if (!lastSpace) { refs.push(-1); lastSpace = true; }
    }
    const words = [];
    let start = -1;
    for (let i = 0; i <= refs.length; i++) {
      if (i < refs.length && refs[i] >= 0) { if (start < 0) start = i; }
      else if (start >= 0) { words.push([start, i]); start = -1; }
    }
    const pow = [1, 27, 729, 19683, 531441], logs = {}, common = new Set();
    for (let n = 1; n <= 4; n++) {
      const table = new Float64Array(pow[n]); table.fill(NGRAM_UNKNOWN_LOG[n]); logs[n] = table;
      NGRAM_LOG[n].forEach(function (value, key) {
        let index = 0;
        for (let i = 0; i < key.length; i++) {
          const ch = key.charCodeAt(i); index = index * 27 + (ch === 32 ? 26 : ch - 65);
        }
        table[index] = value;
      });
    }
    COMMON_WORDS_UPPER.forEach(function (word) {
      if (!/^[A-Z]+$/.test(word)) return;
      let index = 0;
      for (let i = 0; i < word.length; i++) index = index * 27 + (word.charCodeAt(i) - 64);
      common.add(index);
    });
    const codes = new Uint8Array(refs.length);
    function score(key) {
      const L = key.length;
      for (let i = 0; i < refs.length; i++) {
        const ref = refs[i];
        codes[i] = ref < 0 ? 26 : (letters[ref].value - key[ref % L] + 26) % 26;
      }
      let score = 0, length = codes.length;
      for (let n = 4; n >= 1; n--) {
        const table = logs[n], weight = n === 4 ? 5.0 : n === 3 ? 2.0 : n === 2 ? 0.7 : 0.12;
        if (length < n) continue;
        let index = 0;
        for (let i = 0; i < n; i++) index = index * 27 + codes[i];
        score += weight * table[index];
        for (let i = n; i < length; i++) {
          index = (index % pow[n - 1]) * 27 + codes[i];
          score += weight * table[index];
        }
      }
      for (const range of words) {
        let index = 0;
        for (let i = range[0]; i < range[1]; i++) index = index * 27 + codes[i] + 1;
        const length = range[1] - range[0];
        if (common.has(index)) score += 10.0 * length;
        else if (length > 2) score -= 3.0 * length;
      }
      return score;
    }
    return { score: score };
  }

  function solveCipherLegacy(lock) {
    const original = lock.text;
    const letters = [];
    for (let i = 0; i < original.length; i++) {
      const code = original.charCodeAt(i);
      if (code >= 65 && code <= 90) letters.push({ at: i, value: code - 65 });
    }
    if (!letters.length) return original;
    const n = letters.length;
    function applyKey(key) {
      const out = original.split("");
      for (let i = 0; i < n; i++) {
        const x = letters[i];
        out[x.at] = String.fromCharCode(65 + ((x.value - key[i % key.length]) % 26 + 26) % 26);
      }
      return out.join("");
    }
    function initialKey(L) {
      const key = new Array(L).fill(0);
      for (let j = 0; j < L; j++) {
        const hist = new Array(26).fill(0);
        for (let i = j; i < n; i += L) hist[letters[i].value]++;
        let best = 0, bestScore = -Infinity;
        for (let k = 0; k < 26; k++) {
          let s = 0;
          for (let c = 0; c < 26; c++) if (hist[c]) {
            const p = (c - k + 26) % 26;
            s += hist[c] * Math.log(ENGLISH_FREQ[p]);
          }
          if (s > bestScore) { bestScore = s; best = k; }
        }
        key[j] = best;
      }
      return key;
    }
    function icRank() {
      const ranks = [];
      for (let L = 4; L <= 12; L++) {
        let total = 0, weight = 0;
        for (let j = 0; j < L; j++) {
          const h = new Array(26).fill(0);
          let m = 0;
          for (let i = j; i < n; i += L) { h[letters[i].value]++; m++; }
          if (m > 1) {
            let same = 0;
            for (const v of h) same += v * (v - 1);
            total += same / (m * (m - 1)); weight++;
          }
        }
        ranks.push({ L: L, ic: weight ? total / weight : 0 });
      }
      ranks.sort(function (a, b) { return b.ic - a.ic; });
      return ranks.map(function (x) { return x.L; });
    }
    const lengths = icRank();
    const pairCount = n < 180 ? 3 : n < 400 ? 2 : 0;
    const pairLengths = new Set(lengths.slice(0, pairCount));
    let bestText = original, bestScore = -Infinity;
    for (const L of lengths) {
      const usePairs = pairLengths.has(L);
      const starts = [initialKey(L)];
      if (!usePairs && n >= 35 && n < 350) {
        starts.push(new Array(L).fill(0));
        const restartCount = n >= 150 ? 1 : 2;
        for (let z = 0; z < restartCount; z++) {
          let seed = L * 7919 + n + z * 104729;
          const randomKey = new Array(L);
          for (let j = 0; j < L; j++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; randomKey[j] = seed % 26; }
          starts.push(randomKey);
        }
      }
      for (let startIndex = 0; startIndex < starts.length; startIndex++) {
        const key = starts[startIndex].slice();
        let text = applyKey(key), score = cipherScore(text);
        for (let pass = 0; pass < 7; pass++) {
          let changed = false;
          for (let j = 0; j < L; j++) {
            let bestK = key[j], localScore = score, localText = text;
            for (let k = 0; k < 26; k++) {
              if (k === key[j]) continue;
              const old = key[j]; key[j] = k;
              const candidate = applyKey(key);
              const s = cipherScore(candidate);
              if (s > localScore) { localScore = s; bestK = k; localText = candidate; }
              key[j] = old;
            }
            if (bestK !== key[j]) {
              key[j] = bestK; score = localScore; text = localText; changed = true;
            }
          }
          if (!changed) break;
        }
        if (usePairs && startIndex === 0) {
          for (let pass = 0; pass < 2; pass++) {
            let improved = false;
            for (let a = 0; a < L; a++) for (let b = a + 1; b < L; b++) {
              const oldA = key[a], oldB = key[b];
              let bestA = oldA, bestB = oldB, pairScore = score, pairText = text;
              for (let x = 0; x < 26; x++) for (let y = 0; y < 26; y++) {
                if (x === oldA && y === oldB) continue;
                key[a] = x; key[b] = y;
                const candidate = applyKey(key), s = cipherScore(candidate);
                if (s > pairScore) { pairScore = s; bestA = x; bestB = y; pairText = candidate; }
              }
              key[a] = oldA; key[b] = oldB;
              if (pairScore > score + 1e-9) {
                key[a] = bestA; key[b] = bestB; score = pairScore; text = pairText;
                improved = true;
              }
            }
            if (!improved) break;
          }
        }
        if (score > bestScore) { bestScore = score; bestText = text; }
      }
    }
    return bestText;
  }

  function solveCipher(lock) {
    const original = lock.text;
    const letters = [];
    for (let i = 0; i < original.length; i++) {
      const code = original.charCodeAt(i);
      const upper = code >= 65 && code <= 90, lower = code >= 97 && code <= 122;
      if (upper || lower) letters.push({ at: i, value: upper ? code - 65 : code - 97, lower: lower });
    }
    if (!letters.length) return original;
    const n = letters.length;
    const fast = makeFastCipher(original, letters);
    function applyKey(key) {
      const out = original.split("");
      for (let i = 0; i < n; i++) {
        const x = letters[i];
        out[x.at] = String.fromCharCode((x.lower ? 97 : 65) + ((x.value - key[i % key.length]) % 26 + 26) % 26);
      }
      return out.join("");
    }
    function initialKey(L) {
      const key = new Array(L).fill(0);
      for (let j = 0; j < L; j++) {
        const hist = new Array(26).fill(0);
        for (let i = j; i < n; i += L) hist[letters[i].value]++;
        let best = 0, bestScore = -Infinity;
        for (let k = 0; k < 26; k++) {
          let s = 0;
          for (let c = 0; c < 26; c++) if (hist[c]) {
            const p = (c - k + 26) % 26;
            s += hist[c] * Math.log(ENGLISH_FREQ[p]);
          }
          if (s > bestScore) { bestScore = s; best = k; }
        }
        key[j] = best;
      }
      return key;
    }
    function icRank() {
      const ranks = [];
      for (let L = 4; L <= 12; L++) {
        let total = 0, weight = 0;
        for (let j = 0; j < L; j++) {
          const h = new Array(26).fill(0); let m = 0;
          for (let i = j; i < n; i += L) { h[letters[i].value]++; m++; }
          if (m > 1) {
            let same = 0;
            for (const v of h) same += v * (v - 1);
            total += same / (m * (m - 1)); weight++;
          }
        }
        ranks.push({ L: L, ic: weight ? total / weight : 0 });
      }
      ranks.sort(function (a, b) { return b.ic - a.ic; });
      return ranks.map(function (x) { return x.L; });
    }
    function coordinate(key) {
      let text = applyKey(key), score = fast.score(key);
      for (let pass = 0; pass < 7; pass++) {
        let changed = false;
        for (let j = 0; j < key.length; j++) {
          let bestK = key[j], localScore = score, localText = text;
          for (let k = 0; k < 26; k++) {
            if (k === key[j]) continue;
            const old = key[j]; key[j] = k;
            const s = fast.score(key);
            if (s > localScore) { localScore = s; bestK = k; localText = applyKey(key); }
            key[j] = old;
          }
          if (bestK !== key[j]) { key[j] = bestK; score = localScore; text = localText; changed = true; }
        }
        if (!changed) break;
      }
      return { L: key.length, key: key.slice(), text: text, score: score };
    }
    function pairwise(run) {
      const key = run.key.slice(); let text = run.text, score = run.score;
      const L = key.length;
      for (let pass = 0; pass < 2; pass++) {
        let improved = false;
        for (let a = 0; a < L; a++) for (let b = a + 1; b < L; b++) {
          const oldA = key[a], oldB = key[b];
          let bestA = oldA, bestB = oldB, pairScore = score, pairText = text;
          for (let x = 0; x < 26; x++) for (let y = 0; y < 26; y++) {
            if (x === oldA && y === oldB) continue;
            key[a] = x; key[b] = y;
            const s = fast.score(key);
            if (s > pairScore) { pairScore = s; bestA = x; bestB = y; pairText = applyKey(key); }
          }
          key[a] = oldA; key[b] = oldB;
          if (pairScore > score + 1e-9) { key[a] = bestA; key[b] = bestB; score = pairScore; text = pairText; improved = true; }
        }
        if (!improved) break;
      }
      return { L: L, key: key, text: text, score: score };
    }
    const lengths = icRank(), runs = [];
    for (const L of lengths) {
      const starts = [initialKey(L)];
      if (n >= 35 && n < 350) {
        starts.push(new Array(L).fill(0));
        const restartCount = n < 100 ? 12 : n < 180 ? 5 : 1;
        for (let z = 0; z < restartCount; z++) {
          let seed = L * 7919 + n + z * 104729;
          const randomKey = new Array(L);
          for (let j = 0; j < L; j++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; randomKey[j] = seed % 26; }
          starts.push(randomKey);
        }
      }
      let bestRun = null;
      for (const start of starts) {
        const run = coordinate(start.slice());
        if (!bestRun || run.score > bestRun.score) bestRun = run;
      }
      runs.push(bestRun);
    }
    runs.sort(function (a, b) { return b.score - a.score; });
    let best = runs[0];
    const pairCount = n < 100 ? 9 : n < 180 ? 5 : n < 400 ? 2 : 0;
    for (const run of runs.slice(0, pairCount)) {
      const improved = pairwise(run);
      if (improved.score > best.score) best = improved;
    }
    return best.text;
  }

  function solveDials(lock) {
    const n = lock.n, N = n * n;
    const a = new Array(N);
    for (let i = 0; i < N; i++) a[i] = new Uint8Array(N + 1);
    const deltas = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const row = r * n + c;
      for (const d of deltas) {
        const rr = r + d[0], cc = c + d[1];
        if (rr >= 0 && rr < n && cc >= 0 && cc < n) a[row][rr * n + cc] = 1;
      }
      a[row][N] = (5 - (lock.grid[r][c] % 5)) % 5;
    }
    const pivots = [];
    let row = 0;
    const inverse = [0, 1, 3, 2, 4];
    for (let col = 0; col < N && row < N; col++) {
      let p = row;
      while (p < N && a[p][col] === 0) p++;
      if (p === N) continue;
      if (p !== row) { const t = a[p]; a[p] = a[row]; a[row] = t; }
      const inv = inverse[a[row][col]];
      for (let j = col; j <= N; j++) a[row][j] = (a[row][j] * inv) % 5;
      for (let i = row + 1; i < N; i++) {
        const factor = a[i][col];
        if (!factor) continue;
        a[i][col] = 0;
        for (let j = col + 1; j <= N; j++) {
          let value = (a[i][j] - factor * a[row][j]) % 5;
          if (value < 0) value += 5;
          a[i][j] = value;
        }
      }
      pivots.push(col); row++;
    }
    for (let i = row; i < N; i++) if (a[i][N] % 5 !== 0) return lock.grid.map(function (r) { return r.map(function () { return 0; }); });
    const x = new Uint8Array(N);
    for (let i = pivots.length - 1; i >= 0; i--) {
      const col = pivots[i];
      let value = a[i][N];
      for (let j = col + 1; j < N; j++) value -= a[i][j] * x[j];
      value %= 5; if (value < 0) value += 5;
      x[col] = value;
    }
    const result = [];
    for (let r = 0; r < n; r++) result.push(Array.from(x.slice(r * n, (r + 1) * n)));
    return result;
  }

  // Nonogram lines are regular languages. Forward/backward automaton sets
  // propagate a line without enumerating an exponential number of patterns.
  function lineAutomaton(clues) {
    const k = clues.length;
    const gapBase = k + 1;
    const insideBase = gapBase + k;
    const offsets = new Array(k);
    let S = insideBase;
    for (let i = 0; i < k; i++) {
      offsets[i] = S - insideBase;
      S += Math.max(1, clues[i] - 1);
    }
    const tr = new Int32Array(S * 2); tr.fill(-1);
    function set(s, v, t) { tr[s * 2 + v] = t; }
    function inside(i, r) { return insideBase + offsets[i] + r - 1; }
    for (let i = 0; i <= k; i++) {
      if (i === k) { set(i, 0, i); continue; }
      set(i, 0, i);
      const len = clues[i];
      if (len === 1) set(i, 1, i + 1 < k ? gapBase + i + 1 : k);
      else set(i, 1, inside(i, len - 1));
    }
    for (let i = 0; i < k; i++) set(gapBase + i, 0, i);
    for (let i = 0; i < k; i++) {
      const len = clues[i];
      for (let r = 1; r < len; r++) {
        const next = r > 1 ? inside(i, r - 1) : (i + 1 < k ? gapBase + i + 1 : k);
        set(inside(i, r), 1, next);
      }
    }
    return { clues: clues, S: S, tr: tr, start: 0, accept: k };
  }

  function analyzeLine(auto, cells) {
    const N = cells.length, S = auto.S, tr = auto.tr;
    const forward = new Array(N + 1), backward = new Array(N + 1);
    for (let i = 0; i <= N; i++) {
      forward[i] = new Uint8Array(S);
      backward[i] = new Uint8Array(S);
    }
    forward[0][auto.start] = 1;
    function allowed(p, v) { return cells[p] < 0 || cells[p] === v; }
    for (let p = 0; p < N; p++) {
      for (let s = 0; s < S; s++) if (forward[p][s]) {
        for (let v = 0; v <= 1; v++) if (allowed(p, v)) {
          const t = tr[s * 2 + v];
          if (t >= 0) forward[p + 1][t] = 1;
        }
      }
    }
    backward[N][auto.accept] = 1;
    for (let p = N - 1; p >= 0; p--) {
      for (let s = 0; s < S; s++) {
        for (let v = 0; v <= 1; v++) if (allowed(p, v)) {
          const t = tr[s * 2 + v];
          if (t >= 0 && backward[p + 1][t]) { backward[p][s] = 1; break; }
        }
      }
    }
    if (!backward[0][auto.start]) return null;
    const masks = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      let mask = 0;
      for (let v = 0; v <= 1; v++) if (allowed(p, v)) {
        for (let s = 0; s < S; s++) if (forward[p][s]) {
          const t = tr[s * 2 + v];
          if (t >= 0 && backward[p + 1][t]) { mask |= 1 << v; break; }
        }
      }
      masks[p] = mask;
    }
    return masks;
  }

  function solvePictureCell(lock, deadline) {
    const rows = lock.rows, cols = lock.cols;
    const R = rows.length, C = cols.length;
    if (!R || !C) return [];
    const endTime = deadline || Date.now() + 8500;
    const rowAutos = rows.map(lineAutomaton), colAutos = cols.map(lineAutomaton);
    const failed = new Set();
    let nodes = 0;
    function propagate(grid) {
      let changed = true;
      while (changed) {
        if (Date.now() > endTime) return null;
        changed = false;
        for (let r = 0; r < R; r++) {
          const cells = grid.slice(r * C, (r + 1) * C);
          const masks = analyzeLine(rowAutos[r], cells);
          if (!masks) return null;
          for (let c = 0; c < C; c++) if (grid[r * C + c] < 0 && masks[c] !== 3) {
            if (!masks[c]) return null;
            grid[r * C + c] = masks[c] === 1 ? 0 : 1;
            changed = true;
          }
        }
        for (let c = 0; c < C; c++) {
          const cells = new Array(R);
          for (let r = 0; r < R; r++) cells[r] = grid[r * C + c];
          const masks = analyzeLine(colAutos[c], cells);
          if (!masks) return null;
          for (let r = 0; r < R; r++) if (grid[r * C + c] < 0 && masks[r] !== 3) {
            if (!masks[r]) return null;
            grid[r * C + c] = masks[r] === 1 ? 0 : 1;
            changed = true;
          }
        }
      }
      return grid;
    }
    function dfs(grid) {
      if (++nodes > 250000 || Date.now() > endTime) return null;
      grid = propagate(grid);
      if (!grid) return null;
      const key = grid.join("");
      if (failed.has(key)) return null;
      let at = -1, best = -1;
      for (let i = 0; i < grid.length; i++) if (grid[i] < 0) {
        const r = Math.floor(i / C), c = i % C;
        const score = rowAutos[r].clues.length * 3 + colAutos[c].clues.length * 3 + (r + c) * 0.001;
        if (score > best) { best = score; at = i; }
      }
      if (at < 0) return grid;
      for (const v of [1, 0]) {
        const next = grid.slice(); next[at] = v;
        const answer = dfs(next);
        if (answer) return answer;
      }
      failed.add(key);
      return null;
    }
    const result = dfs(new Array(R * C).fill(-1));
    if (!result) return rows.map(function () { return ""; });
    const out = [];
    for (let r = 0; r < R; r++) {
      let s = "";
      for (let c = 0; c < C; c++) s += result[r * C + c] ? "#" : ".";
      out.push(s);
    }
    return out;
  }

  function pictureBackward(auto, allowed) {
    const N = allowed.length, S = auto.S, tr = auto.tr;
    const back = new Array(N + 1);
    for (let i = 0; i <= N; i++) back[i] = new Uint8Array(S);
    back[N][auto.accept] = 1;
    for (let p = N - 1; p >= 0; p--) {
      for (let s = 0; s < S; s++) {
        for (let v = 0; v <= 1; v++) if (allowed[p] & (1 << v)) {
          const t = tr[s * 2 + v];
          if (t >= 0 && back[p + 1][t]) { back[p][s] = 1; break; }
        }
      }
    }
    return back;
  }

  function solvePictureRows(lock) {
    const rows = lock.rows, cols = lock.cols;
    const R = rows.length, C = cols.length;
    if (!R || !C) return [];
    const startTime = Date.now();
    const rowAutos = rows.map(lineAutomaton), colAutos = cols.map(lineAutomaton);
    const colBack = colAutos.map(function (auto) {
      return pictureBackward(auto, new Array(R).fill(3));
    });
    const failed = new Set();
    let nodes = 0;
    function patternsFor(auto, allowed, limit) {
      const back = pictureBackward(auto, allowed), out = [];
      if (!back[0][auto.start]) return out;
      function generate(pos, state, prefix) {
        if (out.length >= limit) return;
        if (pos === allowed.length) {
          if (state === auto.accept) out.push(prefix);
          return;
        }
        for (const v of [1, 0]) if (allowed[pos] & (1 << v)) {
          const t = auto.tr[state * 2 + v];
          if (t >= 0 && back[pos + 1][t]) generate(pos + 1, t, prefix + (v ? "#" : "."));
        }
      }
      generate(0, auto.start, "");
      return out;
    }
    function dfs(r, states) {
      if (++nodes > 2000000 || Date.now() - startTime > 6500) return null;
      if (r === R) return [];
      const key = r + "|" + states.join(",");
      if (failed.has(key)) return null;
      const allowed = new Array(C);
      for (let c = 0; c < C; c++) {
        const auto = colAutos[c], state = states[c], tr = auto.tr;
        let mask = 0;
        for (let v = 0; v <= 1; v++) {
          const t = tr[state * 2 + v];
          if (t >= 0 && colBack[c][r + 1][t]) mask |= 1 << v;
        }
        if (!mask) { failed.add(key); return null; }
        allowed[c] = mask;
      }
      const patterns = patternsFor(rowAutos[r], allowed, 10000);
      for (const pattern of patterns) {
        const next = new Array(C);
        for (let c = 0; c < C; c++) {
          const v = pattern.charCodeAt(c) === 35 ? 1 : 0;
          next[c] = colAutos[c].tr[states[c] * 2 + v];
        }
        const tail = dfs(r + 1, next);
        if (tail) return [pattern].concat(tail);
      }
      failed.add(key);
      return null;
    }
    const result = dfs(0, colAutos.map(function () { return 0; }));
    if (result) return result;
    return solvePictureCell(lock, startTime + 8500);
  }

  function solvePicture(lock) { return solvePictureRows(lock); }

  const DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // R D L U
  function mirrorTurn(dir, mirror) { return mirror === "/" ? 3 - dir : dir ^ 1; }

  function laserSimulate(grid, mirrors, R, C) {
    let r = 0, c = 0, dir = 0;
    const seenState = new Set(), crystals = new Set(), path = [];
    let guard = 0;
    while (guard++ < R * C * 8 + 20) {
      if (r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === "#") break;
      const state = r * C + c + ":" + dir;
      if (seenState.has(state)) break;
      seenState.add(state);
      if (grid[r][c] === "*") crystals.add(r * C + c);
      const mirror = mirrors.get(r * C + c) || null;
      path.push({ r: r, c: c, dir: dir, mirror: mirror });
      if (mirror) dir = mirrorTurn(dir, mirror);
      r += DIR[dir][0]; c += DIR[dir][1];
    }
    return { crystals: crystals, path: path };
  }

  function solveLasers(lock) {
    const grid = lock.grid, R = grid.length, C = grid[0].length;
    const totalCrystals = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (grid[r][c] === "*") totalCrystals.push(r * C + c);
    }
    if (!totalCrystals.length) return [];
    const target = new Set(totalCrystals);
    const initial = laserSimulate(grid, new Map(), R, C);
    if (initial.crystals.size === target.size) return [];
    const heap = [];
    function priority(node) {
      return node.crystals.size * 1000 - node.mirrors.length * 12 - node.sim.path.length * 0.02;
    }
    function push(node) {
      heap.push(node);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (priority(heap[p]) >= priority(heap[i])) break;
        const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    }
    function pop() {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        while (true) {
          const l = i * 2 + 1, r = l + 1;
          let best = i;
          if (l < heap.length && priority(heap[l]) > priority(heap[best])) best = l;
          if (r < heap.length && priority(heap[r]) > priority(heap[best])) best = r;
          if (best === i) break;
          const t = heap[i]; heap[i] = heap[best]; heap[best] = t; i = best;
        }
      }
      return top;
    }
    function keyOf(map) {
      return Array.from(map.entries()).sort(function (a, b) { return a[0] - b[0]; })
        .map(function (x) { return x[0] + ":" + x[1]; }).join("|");
    }
    const seen = new Set([""]);
    push({ mirrors: new Map(), sim: initial, crystals: initial.crystals });
    let nodes = 0;
    const startTime = Date.now();
    while (heap.length && nodes++ < 120000 && Date.now() - startTime < 8500) {
      const node = pop();
      if (node.crystals.size === target.size) {
        return Array.from(node.mirrors.entries()).sort(function (a, b) { return a[0] - b[0]; })
          .map(function (e) { return [Math.floor(e[0] / C), e[0] % C, e[1]]; });
      }
      if (node.mirrors.size >= lock.mirrors) continue;
      const candidates = new Set();
      for (const p of node.sim.path) {
        const id = p.r * C + p.c;
        if (grid[p.r][p.c] === "." && !node.mirrors.has(id)) candidates.add(id);
      }
      for (const id of candidates) {
        for (const m of ["/", "\\"]) {
          const next = new Map(node.mirrors); next.set(id, m);
          const key = keyOf(next);
          if (seen.has(key)) continue;
          seen.add(key);
          const sim = laserSimulate(grid, next, R, C);
          push({ mirrors: next, sim: sim, crystals: sim.crystals });
        }
      }
    }
    return [];
  }

  function solveGuards(lock) {
    const grid = lock.grid, R = grid.length, C = grid[0].length;
    const guards = lock.guards;
    let start = -1, exit = -1;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (grid[r][c] === "S") start = r * C + c;
      if (grid[r][c] === "E") exit = r * C + c;
    }
    if (start < 0 || exit < 0 || start === exit) return "";
    const floor = new Uint8Array(R * C);
    for (let i = 0; i < floor.length; i++) {
      floor[i] = grid[Math.floor(i / C)][i % C] !== "#" ? 1 : 0;
    }
    const phases0 = guards.map(function () { return 0; });
    const seenByGuard = guards.map(function (g) {
      const path = g.path, out = new Array(path.length);
      for (let t = 0; t < path.length; t++) {
        const q = path[t], next = path[(t + 1) % path.length];
        const set = new Set([q[0] * C + q[1]]);
        const dr = next[0] - q[0], dc = next[1] - q[1];
        if (dr || dc) {
          const stepR = Math.sign(dr), stepC = Math.sign(dc);
          for (let s = 1; s <= 4; s++) {
            const r = q[0] + stepR * s, c = q[1] + stepC * s;
            if (r < 0 || r >= R || c < 0 || c >= C || grid[r][c] === "#") break;
            set.add(r * C + c);
          }
        }
        out[t] = set;
      }
      return out;
    });
    const queue = [{ p: start, phases: phases0, parent: -1, move: "" }];
    const visited = new Set();
    function stateKey(p, phases) { return p + "|" + phases.join(","); }
    visited.add(stateKey(start, phases0));
    let head = 0;
    const moves = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"], [0, 0, "W"]];
    while (head < queue.length) {
      const node = queue[head++];
      const currentIndex = head - 1;
      const pr = Math.floor(node.p / C), pc = node.p % C;
      for (const mv of moves) {
        const r = pr + mv[0], c = pc + mv[1], p = r * C + c;
        if (r < 0 || r >= R || c < 0 || c >= C || !floor[p]) continue;
        const phases = new Array(guards.length);
        let okay = true;
        for (let g = 0; g < guards.length; g++) {
          const path = guards[g].path, L = path.length;
          const nextPhase = (node.phases[g] + 1) % L;
          phases[g] = nextPhase;
          const q = path[node.phases[g]], nq = path[nextPhase];
          const qid = q[0] * C + q[1], nqid = nq[0] * C + nq[1];
          if (node.p === nqid && p === qid) { okay = false; break; }
          if (seenByGuard[g][nextPhase].has(p)) { okay = false; break; }
        }
        if (!okay) continue;
        const key = stateKey(p, phases);
        if (visited.has(key)) continue;
        visited.add(key);
        const childIndex = queue.length;
        queue.push({ p: p, phases: phases, parent: currentIndex, move: mv[2] });
        if (p === exit) {
          let s = "", at = childIndex;
          while (at > 0) { s = queue[at].move + s; at = queue[at].parent; }
          return s;
        }
      }
    }
    return "";
  }

  function solveCrates(lock) {
    const grid = lock.grid, R = grid.length;
    const C = Math.max.apply(null, grid.map(function (r) { return r.length; }));
    const N = R * C;
    const floor = new Uint8Array(N), target = new Uint8Array(N), walls = new Uint8Array(N);
    let player = -1;
    let crates = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const ch = grid[r][c] || " ", id = r * C + c;
      if (ch === "#" || c >= grid[r].length) { walls[id] = 1; continue; }
      floor[id] = 1;
      if (ch === "@" || ch === "+") player = id;
      if (ch === "$" || ch === "*") crates.push(id);
      if (ch === "." || ch === "*" || ch === "+") target[id] = 1;
    }
    if (player < 0) return "";
    const targets = [];
    for (let i = 0; i < N; i++) if (target[i]) targets.push(i);
    const deltas = [[-1, 0, "U"], [1, 0, "D"], [0, -1, "L"], [0, 1, "R"]];
    const neighbors = new Array(N);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const id = r * C + c, ns = [];
      if (!floor[id]) continue;
      for (const d of deltas) {
        const rr = r + d[0], cc = c + d[1];
        if (rr >= 0 && rr < R && cc >= 0 && cc < C && floor[rr * C + cc]) {
          ns.push({ id: rr * C + cc, move: d[2] });
        }
      }
      neighbors[id] = ns;
    }
    function crateKey(a) {
      return a.slice().sort(function (x, y) { return x - y; }).join(",");
    }
    function isGoal(a) {
      for (const c of a) if (!target[c]) return false;
      return true;
    }
    function cornerDead(c) {
      if (target[c]) return false;
      const r = Math.floor(c / C), col = c % C;
      function wall(rr, cc) {
        return rr < 0 || rr >= R || cc < 0 || cc >= C || walls[rr * C + cc];
      }
      const u = wall(r - 1, col), d = wall(r + 1, col);
      const l = wall(r, col - 1), rr = wall(r, col + 1);
      return (u && l) || (u && rr) || (d && l) || (d && rr);
    }
    function heuristic(a) {
      let h = 0;
      for (const c of a) {
        if (target[c]) continue;
        const r = Math.floor(c / C), col = c % C;
        let best = 1e9;
        for (const t of targets) {
          best = Math.min(best, Math.abs(Math.floor(t / C) - r) + Math.abs(t % C - col));
        }
        h += best === 1e9 ? 100 : best;
      }
      return h;
    }
    const heap = [];
    function score(node) { return node.g + node.h * 1.35; }
    function pushNode(node) {
      heap.push(node);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (score(heap[p]) <= score(heap[i])) break;
        const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    }
    function popNode() {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        while (true) {
          const l = i * 2 + 1, r = l + 1;
          let best = i;
          if (l < heap.length && score(heap[l]) < score(heap[best])) best = l;
          if (r < heap.length && score(heap[r]) < score(heap[best])) best = r;
          if (best === i) break;
          const t = heap[i]; heap[i] = heap[best]; heap[best] = t; i = best;
        }
      }
      return top;
    }
    const firstCrates = crates.slice().sort(function (a, b) { return a - b; });
    const root = {
      crates: firstCrates, player: player, g: 0, h: heuristic(firstCrates),
      parent: null, walk: "", push: ""
    };
    pushNode(root);
    const exactSeen = new Set(), regionSeen = new Set();
    exactSeen.add(crateKey(firstCrates) + "|" + player);
    let expanded = 0;
    const startTime = Date.now();
    while (heap.length && expanded++ < 180000 && Date.now() - startTime < 8500) {
      const node = popNode();
      if (isGoal(node.crates)) {
        const parts = [];
        let at = node;
        while (at && at.parent) { parts.push(at.walk + at.push); at = at.parent; }
        let s = "";
        for (let i = parts.length - 1; i >= 0; i--) s += parts[i];
        return s;
      }
      const ck = crateKey(node.crates), occupied = new Set(node.crates);
      const reach = new Int32Array(N); reach.fill(-2);
      const prev = new Int32Array(N); prev.fill(-1);
      const prevMove = new Array(N).fill("");
      const queue = new Int32Array(N);
      let qh = 0, qt = 0;
      reach[node.player] = -1; queue[qt++] = node.player;
      while (qh < qt) {
        const p = queue[qh++];
        for (const nb of neighbors[p] || []) {
          if (occupied.has(nb.id) || reach[nb.id] !== -2) continue;
          reach[nb.id] = p; prev[nb.id] = p; prevMove[nb.id] = nb.move;
          queue[qt++] = nb.id;
        }
      }
      let canonical = N;
      for (let i = 0; i < N; i++) if (reach[i] !== -2 && i < canonical) canonical = i;
      const regionKey = ck + "|" + canonical;
      if (regionSeen.has(regionKey)) continue;
      regionSeen.add(regionKey);
      function walkingPath(destination) {
        if (destination === node.player) return "";
        if (reach[destination] === -2) return null;
        const rev = [];
        let at = destination;
        while (at !== node.player) { rev.push(prevMove[at]); at = prev[at]; }
        rev.reverse();
        return rev.join("");
      }
      for (const crate of node.crates) {
        const r = Math.floor(crate / C), c = crate % C;
        for (const d of deltas) {
          const br = r - d[0], bc = c - d[1], ar = r + d[0], ac = c + d[1];
          if (br < 0 || br >= R || bc < 0 || bc >= C || ar < 0 || ar >= R || ac < 0 || ac >= C) continue;
          const behind = br * C + bc, ahead = ar * C + ac;
          if (!floor[behind] || !floor[ahead] || occupied.has(ahead) || reach[behind] === -2) continue;
          const nextCrates = node.crates.slice();
          nextCrates[nextCrates.indexOf(crate)] = ahead;
          nextCrates.sort(function (a, b) { return a - b; });
          if (nextCrates.some(cornerDead)) continue;
          const walk = walkingPath(behind);
          if (walk === null) continue;
          const exact = crateKey(nextCrates) + "|" + crate;
          if (exactSeen.has(exact)) continue;
          exactSeen.add(exact);
          pushNode({
            crates: nextCrates, player: crate, g: node.g + 1, h: heuristic(nextCrates),
            parent: node, walk: walk, push: d[2]
          });
        }
      }
    }
    return "";
  }

  function solveLoot(lock) {
    const W = lock.weight, V = lock.volume, items = lock.items;
    let states = [{ w: 0, v: 0, g: 0, mask: 0n }];
    function prune(input) {
      input.sort(function (a, b) { return a.w - b.w || a.v - b.v || b.g - a.g; });
      const volumes = Array.from(new Set(input.map(function (s) { return s.v; }))).sort(function (a, b) { return a - b; });
      const index = new Map();
      volumes.forEach(function (v, i) { index.set(v, i + 1); });
      const size = volumes.length + 1;
      const bestGold = new Int32Array(size); bestGold.fill(-1);
      const bestMask = new Array(size).fill(0n);
      function query(i) {
        let g = -1, mask = 0n;
        while (i > 0) {
          if (bestGold[i] > g) { g = bestGold[i]; mask = bestMask[i]; }
          i -= i & -i;
        }
        return [g, mask];
      }
      function update(i, g, mask) {
        while (i < size) {
          if (g > bestGold[i]) { bestGold[i] = g; bestMask[i] = mask; }
          i += i & -i;
        }
      }
      const out = [];
      for (const s of input) {
        const q = query(index.get(s.v));
        if (q[0] >= s.g) continue;
        out.push(s);
        update(index.get(s.v), s.g, s.mask);
      }
      return out;
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i], bit = 1n << BigInt(i), next = states.slice();
      for (const s of states) {
        const w = s.w + item.w, v = s.v + item.v;
        if (w <= W && v <= V) next.push({ w: w, v: v, g: s.g + item.gold, mask: s.mask | bit });
      }
      states = prune(next);
      if (states.length > 180000 && W * V <= 3000000) return lootDP(W, V, items);
    }
    let best = states[0];
    for (const s of states) if (s.g > best.g) best = s;
    const out = [];
    for (let i = 0; i < items.length; i++) {
      if ((best.mask & (1n << BigInt(i))) !== 0n) out.push(i);
    }
    return out;
  }

  function lootDP(W, V, items) {
    const N = (W + 1) * (V + 1);
    const gold = new Int32Array(N); gold.fill(-1);
    const masks = new Array(N).fill(0n);
    gold[0] = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], bit = 1n << BigInt(i);
      for (let w = W; w >= it.w; w--) for (let v = V; v >= it.v; v--) {
        const prev = (w - it.w) * (V + 1) + (v - it.v);
        const at = w * (V + 1) + v;
        if (gold[prev] >= 0 && gold[prev] + it.gold > gold[at]) {
          gold[at] = gold[prev] + it.gold;
          masks[at] = masks[prev] | bit;
        }
      }
    }
    let best = 0, bestGold = -1;
    for (let i = 0; i < N; i++) if (gold[i] > bestGold) { bestGold = gold[i]; best = i; }
    const out = [], mask = masks[best];
    for (let i = 0; i < items.length; i++) {
      if ((mask & (1n << BigInt(i))) !== 0n) out.push(i);
    }
    return out;
  }

  function crack(lock) {
    switch (lock.type) {
      case "keypad": return solveKeypad(lock);
      case "cipher": return solveCipher(lock);
      case "dials": return solveDials(lock);
      case "picture": return solvePicture(lock);
      case "lasers": return solveLasers(lock);
      case "guards": return solveGuards(lock);
      case "crates": return solveCrates(lock);
      case "loot": return solveLoot(lock);
      default: throw new Error("Unknown lock type: " + lock.type);
    }
  }

  root.crack = crack;
})(typeof globalThis !== "undefined" ? globalThis : this);
