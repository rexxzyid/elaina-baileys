/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
/* Phone country metadata adapted from whalibmob (MIT, Kunboruto20). */
// '000'/'000' looks like a SIM-less third-party client, so map to a real operator.
const COUNTRY_META = {
  '1':   { mcc: '310', mnc: '410', lg: 'en', lc: 'US' }, // US (AT&T)
  '7':   { mcc: '250', mnc: '01',  lg: 'ru', lc: 'RU' }, // Russia
  '20':  { mcc: '602', mnc: '01',  lg: 'ar', lc: 'EG' }, // Egypt
  '27':  { mcc: '655', mnc: '10',  lg: 'en', lc: 'ZA' }, // South Africa
  '30':  { mcc: '202', mnc: '01',  lg: 'el', lc: 'GR' }, // Greece
  '31':  { mcc: '204', mnc: '04',  lg: 'nl', lc: 'NL' }, // Netherlands
  '32':  { mcc: '206', mnc: '01',  lg: 'nl', lc: 'BE' }, // Belgium
  '33':  { mcc: '208', mnc: '01',  lg: 'fr', lc: 'FR' }, // France
  '34':  { mcc: '214', mnc: '01',  lg: 'es', lc: 'ES' }, // Spain
  '36':  { mcc: '216', mnc: '01',  lg: 'hu', lc: 'HU' }, // Hungary
  '39':  { mcc: '222', mnc: '01',  lg: 'it', lc: 'IT' }, // Italy
  '40':  { mcc: '226', mnc: '010', lg: 'ro', lc: 'RO' }, // Romania (Orange)
  '41':  { mcc: '228', mnc: '01',  lg: 'de', lc: 'CH' }, // Switzerland
  '43':  { mcc: '232', mnc: '01',  lg: 'de', lc: 'AT' }, // Austria
  '44':  { mcc: '234', mnc: '30',  lg: 'en', lc: 'GB' }, // UK
  '45':  { mcc: '238', mnc: '01',  lg: 'da', lc: 'DK' }, // Denmark
  '46':  { mcc: '240', mnc: '01',  lg: 'sv', lc: 'SE' }, // Sweden
  '47':  { mcc: '242', mnc: '01',  lg: 'no', lc: 'NO' }, // Norway
  '48':  { mcc: '260', mnc: '01',  lg: 'pl', lc: 'PL' }, // Poland
  '49':  { mcc: '262', mnc: '01',  lg: 'de', lc: 'DE' }, // Germany
  '51':  { mcc: '716', mnc: '10',  lg: 'es', lc: 'PE' }, // Peru
  '52':  { mcc: '334', mnc: '020', lg: 'es', lc: 'MX' }, // Mexico
  '54':  { mcc: '722', mnc: '310', lg: 'es', lc: 'AR' }, // Argentina
  '55':  { mcc: '724', mnc: '05',  lg: 'pt', lc: 'BR' }, // Brazil
  '56':  { mcc: '730', mnc: '01',  lg: 'es', lc: 'CL' }, // Chile
  '57':  { mcc: '732', mnc: '101', lg: 'es', lc: 'CO' }, // Colombia
  '58':  { mcc: '734', mnc: '04',  lg: 'es', lc: 'VE' }, // Venezuela
  '60':  { mcc: '502', mnc: '12',  lg: 'ms', lc: 'MY' }, // Malaysia
  '61':  { mcc: '505', mnc: '01',  lg: 'en', lc: 'AU' }, // Australia
  '62':  { mcc: '510', mnc: '01',  lg: 'id', lc: 'ID' }, // Indonesia
  '63':  { mcc: '515', mnc: '01',  lg: 'en', lc: 'PH' }, // Philippines
  '64':  { mcc: '530', mnc: '01',  lg: 'en', lc: 'NZ' }, // New Zealand
  '65':  { mcc: '525', mnc: '01',  lg: 'en', lc: 'SG' }, // Singapore
  '66':  { mcc: '520', mnc: '01',  lg: 'th', lc: 'TH' }, // Thailand
  '81':  { mcc: '440', mnc: '10',  lg: 'ja', lc: 'JP' }, // Japan
  '82':  { mcc: '450', mnc: '05',  lg: 'ko', lc: 'KR' }, // South Korea
  '84':  { mcc: '452', mnc: '01',  lg: 'vi', lc: 'VN' }, // Vietnam
  '86':  { mcc: '460', mnc: '00',  lg: 'zh', lc: 'CN' }, // China
  '90':  { mcc: '286', mnc: '01',  lg: 'tr', lc: 'TR' }, // Turkey
  '91':  { mcc: '404', mnc: '20',  lg: 'en', lc: 'IN' }, // India (Airtel)
  '92':  { mcc: '410', mnc: '01',  lg: 'ur', lc: 'PK' }, // Pakistan
  '93':  { mcc: '412', mnc: '01',  lg: 'fa', lc: 'AF' }, // Afghanistan
  '94':  { mcc: '413', mnc: '02',  lg: 'si', lc: 'LK' }, // Sri Lanka
  '95':  { mcc: '414', mnc: '01',  lg: 'my', lc: 'MM' }, // Myanmar
  '98':  { mcc: '432', mnc: '11',  lg: 'fa', lc: 'IR' }, // Iran
  '212': { mcc: '604', mnc: '01',  lg: 'ar', lc: 'MA' }, // Morocco
  '213': { mcc: '603', mnc: '01',  lg: 'ar', lc: 'DZ' }, // Algeria
  '216': { mcc: '605', mnc: '02',  lg: 'ar', lc: 'TN' }, // Tunisia
  '218': { mcc: '606', mnc: '01',  lg: 'ar', lc: 'LY' }, // Libya
  '234': { mcc: '621', mnc: '20',  lg: 'en', lc: 'NG' }, // Nigeria
  '254': { mcc: '639', mnc: '02',  lg: 'en', lc: 'KE' }, // Kenya
  '255': { mcc: '640', mnc: '02',  lg: 'sw', lc: 'TZ' }, // Tanzania
  '256': { mcc: '641', mnc: '10',  lg: 'en', lc: 'UG' }, // Uganda
  '351': { mcc: '268', mnc: '01',  lg: 'pt', lc: 'PT' }, // Portugal
  '353': { mcc: '272', mnc: '01',  lg: 'en', lc: 'IE' }, // Ireland
  '358': { mcc: '244', mnc: '03',  lg: 'fi', lc: 'FI' }, // Finland
  '380': { mcc: '255', mnc: '01',  lg: 'uk', lc: 'UA' }, // Ukraine
  '420': { mcc: '230', mnc: '01',  lg: 'cs', lc: 'CZ' }, // Czech Republic
  '966': { mcc: '420', mnc: '01',  lg: 'ar', lc: 'SA' }, // Saudi Arabia
  '971': { mcc: '424', mnc: '02',  lg: 'ar', lc: 'AE' }, // UAE
  '972': { mcc: '425', mnc: '01',  lg: 'he', lc: 'IL' }, // Israel
  '880': { mcc: '470', mnc: '01',  lg: 'bn', lc: 'BD' }, // Bangladesh
  // From the ITU tables: one real operator per country (else 000/000 = no SIM).
  '53':    { mcc: '368', mnc: '01', lg: 'es', lc: 'CU' }, // Cuba (CUBACEL)
  '211':   { mcc: '659', mnc: '02', lg: 'en', lc: 'SS' }, // South Sudan (MTN)
  '220':   { mcc: '607', mnc: '01', lg: 'en', lc: 'GM' }, // Gambia (Gamcel)
  '221':   { mcc: '608', mnc: '01', lg: 'fr', lc: 'SN' }, // Senegal (Orange)
  '222':   { mcc: '609', mnc: '01', lg: 'ar', lc: 'MR' }, // Mauritania (Mattel)
  '223':   { mcc: '610', mnc: '01', lg: 'fr', lc: 'ML' }, // Mali (Malitel)
  '224':   { mcc: '611', mnc: '01', lg: 'fr', lc: 'GN' }, // Guinea (Orange)
  '225':   { mcc: '612', mnc: '02', lg: 'fr', lc: 'CI' }, // Ivory Coast (Moov)
  '226':   { mcc: '613', mnc: '01', lg: 'fr', lc: 'BF' }, // Burkina Faso (Telmob)
  '227':   { mcc: '614', mnc: '01', lg: 'fr', lc: 'NE' }, // Niger (SahelCom)
  '228':   { mcc: '615', mnc: '01', lg: 'fr', lc: 'TG' }, // Togo (Togo Cell)
  '229':   { mcc: '616', mnc: '01', lg: 'fr', lc: 'BJ' }, // Benin (Benin Telecoms Mob)
  '230':   { mcc: '617', mnc: '01', lg: 'en', lc: 'MU' }, // Mauritius (my.t)
  '231':   { mcc: '618', mnc: '01', lg: 'en', lc: 'LR' }, // Liberia (Lonestar Cell MTN)
  '232':   { mcc: '619', mnc: '01', lg: 'en', lc: 'SL' }, // Sierra Leone (Orange)
  '233':   { mcc: '620', mnc: '01', lg: 'en', lc: 'GH' }, // Ghana (MTN)
  '235':   { mcc: '622', mnc: '01', lg: 'ar', lc: 'TD' }, // Chad (Airtel)
  '236':   { mcc: '623', mnc: '01', lg: 'fr', lc: 'CF' }, // Central African Republic (Moov)
  '237':   { mcc: '624', mnc: '01', lg: 'en', lc: 'CM' }, // Cameroon (MTN Cameroon)
  '238':   { mcc: '625', mnc: '01', lg: 'pt', lc: 'CV' }, // Cape Verde (CVMOVEL)
  '239':   { mcc: '626', mnc: '01', lg: 'pt', lc: 'ST' }, // São Tomé and Príncipe (CSTmovel)
  '240':   { mcc: '627', mnc: '01', lg: 'fr', lc: 'GQ' }, // Equatorial Guinea (Orange GQ)
  '241':   { mcc: '628', mnc: '01', lg: 'fr', lc: 'GA' }, // Gabon (Libertis)
  '242':   { mcc: '629', mnc: '01', lg: 'fr', lc: 'CG' }, // Republic of the Congo (Airtel)
  '243':   { mcc: '630', mnc: '01', lg: 'fr', lc: 'CD' }, // DR Congo (Vodacom)
  '244':   { mcc: '631', mnc: '02', lg: 'pt', lc: 'AO' }, // Angola (UNITEL)
  '245':   { mcc: '632', mnc: '01', lg: 'pt', lc: 'GW' }, // Guinea-Bissau (Guinetel)
  '248':   { mcc: '633', mnc: '01', lg: 'en', lc: 'SC' }, // Seychelles (Cable & Wireless)
  '249':   { mcc: '634', mnc: '01', lg: 'ar', lc: 'SD' }, // Sudan (Zain SD)
  '250':   { mcc: '635', mnc: '10', lg: 'en', lc: 'RW' }, // Rwanda (MTN)
  '251':   { mcc: '636', mnc: '01', lg: 'am', lc: 'ET' }, // Ethiopia (MTN)
  '252':   { mcc: '637', mnc: '01', lg: 'ar', lc: 'SO' }, // Somalia (Telesom)
  '253':   { mcc: '638', mnc: '01', lg: 'ar', lc: 'DJ' }, // Djibouti (Evatis)
  '257':   { mcc: '642', mnc: '01', lg: 'fr', lc: 'BI' }, // Burundi (econet Leo)
  '258':   { mcc: '643', mnc: '01', lg: 'pt', lc: 'MZ' }, // Mozambique (mCel)
  '260':   { mcc: '645', mnc: '01', lg: 'en', lc: 'ZM' }, // Zambia (Airtel)
  '261':   { mcc: '646', mnc: '01', lg: 'fr', lc: 'MG' }, // Madagascar (Airtel)
  '263':   { mcc: '648', mnc: '01', lg: 'en', lc: 'ZW' }, // Zimbabwe (Net*One)
  '264':   { mcc: '649', mnc: '01', lg: 'af', lc: 'NA' }, // Namibia (MTC)
  '265':   { mcc: '650', mnc: '01', lg: 'en', lc: 'MW' }, // Malawi (TNM)
  '266':   { mcc: '651', mnc: '01', lg: 'en', lc: 'LS' }, // Lesotho (Vodacom)
  '267':   { mcc: '652', mnc: '01', lg: 'en', lc: 'BW' }, // Botswana (Mascom)
  '268':   { mcc: '653', mnc: '02', lg: 'en', lc: 'SZ' }, // Eswatini (Eswatini Mobile Li)
  '269':   { mcc: '654', mnc: '01', lg: 'ar', lc: 'KM' }, // Comoros (HURI)
  '290':   { mcc: '658', mnc: '01', lg: 'en', lc: 'SH' }, // Saint Helena, Ascension and Tristan da Cunha (Sure)
  '291':   { mcc: '657', mnc: '01', lg: 'ar', lc: 'ER' }, // Eritrea (Eritel)
  '297':   { mcc: '363', mnc: '01', lg: 'nl', lc: 'AW' }, // Aruba (SETAR)
  '298':   { mcc: '288', mnc: '01', lg: 'da', lc: 'FO' }, // Faroe Islands (Føroya Tele)
  '299':   { mcc: '290', mnc: '01', lg: 'kl', lc: 'GL' }, // Greenland (tusass)
  '350':   { mcc: '266', mnc: '01', lg: 'en', lc: 'GI' }, // Gibraltar (GibTel)
  '352':   { mcc: '270', mnc: '01', lg: 'de', lc: 'LU' }, // Luxembourg (POST)
  '354':   { mcc: '274', mnc: '01', lg: 'is', lc: 'IS' }, // Iceland (Síminn)
  '355':   { mcc: '276', mnc: '01', lg: 'sq', lc: 'AL' }, // Albania (ONE)
  '356':   { mcc: '278', mnc: '01', lg: 'en', lc: 'MT' }, // Malta (Epic)
  '357':   { mcc: '280', mnc: '01', lg: 'el', lc: 'CY' }, // Cyprus (Cytamobile-Vodafon)
  '359':   { mcc: '284', mnc: '01', lg: 'bg', lc: 'BG' }, // Bulgaria (A1 BG)
  '370':   { mcc: '246', mnc: '01', lg: 'lt', lc: 'LT' }, // Lithuania (Telia)
  '371':   { mcc: '247', mnc: '01', lg: 'lv', lc: 'LV' }, // Latvia (LMT)
  '372':   { mcc: '248', mnc: '01', lg: 'et', lc: 'EE' }, // Estonia (Telia)
  '373':   { mcc: '259', mnc: '01', lg: 'ro', lc: 'MD' }, // Moldova (Orange)
  '374':   { mcc: '283', mnc: '01', lg: 'hy', lc: 'AM' }, // Armenia (Beeline)
  '375':   { mcc: '257', mnc: '01', lg: 'be', lc: 'BY' }, // Belarus (A1)
  '376':   { mcc: '213', mnc: '03', lg: 'ca', lc: 'AD' }, // Andorra (Som, Mobiland)
  '377':   { mcc: '212', mnc: '10', lg: 'fr', lc: 'MC' }, // Monaco (Office des Telepho)
  '378':   { mcc: '292', mnc: '01', lg: 'it', lc: 'SM' }, // San Marino (PRIMA)
  '381':   { mcc: '220', mnc: '01', lg: 'sr', lc: 'RS' }, // Serbia (Yettel)
  '382':   { mcc: '297', mnc: '01', lg: 'en', lc: 'ME' }, // Montenegro (One)
  '383':   { mcc: '221', mnc: '01', lg: 'sq', lc: 'XK' }, // Kosovo (Vala)
  '385':   { mcc: '219', mnc: '01', lg: 'hr', lc: 'HR' }, // Croatia (HT HR)
  '386':   { mcc: '293', mnc: '10', lg: 'sl', lc: 'SI' }, // Slovenia (SŽ - Infrastruktur)
  '387':   { mcc: '218', mnc: '03', lg: 'bs', lc: 'BA' }, // Bosnia and Herzegovina (HT-ERONET)
  '389':   { mcc: '294', mnc: '01', lg: 'mk', lc: 'MK' }, // North Macedonia (Telekom.mk)
  '421':   { mcc: '231', mnc: '01', lg: 'sk', lc: 'SK' }, // Slovakia (Orange)
  '423':   { mcc: '295', mnc: '01', lg: 'de', lc: 'LI' }, // Liechtenstein (Swisscom)
  '500':   { mcc: '750', mnc: '001', lg: 'en', lc: 'FK' }, // Falkland Islands (Sure)
  '501':   { mcc: '702', mnc: '67', lg: 'en', lc: 'BZ' }, // Belize (DigiCell)
  '502':   { mcc: '704', mnc: '01', lg: 'es', lc: 'GT' }, // Guatemala (Claro)
  '503':   { mcc: '706', mnc: '01', lg: 'es', lc: 'SV' }, // El Salvador (Claro)
  '504':   { mcc: '708', mnc: '001', lg: 'es', lc: 'HN' }, // Honduras (Claro)
  '505':   { mcc: '710', mnc: '21', lg: 'es', lc: 'NI' }, // Nicaragua (Claro)
  '506':   { mcc: '712', mnc: '01', lg: 'es', lc: 'CR' }, // Costa Rica (Kölbi ICE)
  '507':   { mcc: '714', mnc: '01', lg: 'es', lc: 'PA' }, // Panama (Cable & Wireless)
  '508':   { mcc: '308', mnc: '01', lg: 'fr', lc: 'PM' }, // Saint Pierre and Miquelon (Ameris)
  '509':   { mcc: '372', mnc: '02', lg: 'fr', lc: 'HT' }, // Haiti (Digicel)
  '591':   { mcc: '736', mnc: '01', lg: 'es', lc: 'BO' }, // Bolivia (Viva)
  '592':   { mcc: '738', mnc: '00', lg: 'en', lc: 'GY' }, // Guyana (E-Networks)
  '593':   { mcc: '740', mnc: '00', lg: 'es', lc: 'EC' }, // Ecuador (Movistar)
  '590':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'GP' }, // Guadeloupe (Orange)
  '596':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'MQ' }, // Martinique (Orange)
  '262':   { mcc: '647', mnc: '00', lg: 'fr', lc: 'RE' }, // Réunion (Orange)
  '594':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'GF' }, // French Guiana (Orange)
  '595':   { mcc: '744', mnc: '01', lg: 'es', lc: 'PY' }, // Paraguay (VOX)
  '597':   { mcc: '746', mnc: '02', lg: 'nl', lc: 'SR' }, // Suriname (Telesur)
  '598':   { mcc: '748', mnc: '01', lg: 'es', lc: 'UY' }, // Uruguay (Antel)
  '670':   { mcc: '514', mnc: '01', lg: 'pt', lc: 'TL' }, // Timor-Leste (Telkomcel)
  '672':   { mcc: '505', mnc: '10', lg: 'en', lc: 'NF' }, // Norfolk Island (Norfolk Telecom)
  '673':   { mcc: '528', mnc: '02', lg: 'ms', lc: 'BN' }, // Brunei (PCSB)
  '674':   { mcc: '536', mnc: '02', lg: 'en', lc: 'NR' }, // Nauru (Digicel)
  '675':   { mcc: '537', mnc: '01', lg: 'en', lc: 'PG' }, // Papua New Guinea (bmobile)
  '676':   { mcc: '539', mnc: '01', lg: 'en', lc: 'TO' }, // Tonga (U-Call)
  '677':   { mcc: '540', mnc: '01', lg: 'en', lc: 'SB' }, // Solomon Islands (BREEZE)
  '678':   { mcc: '541', mnc: '00', lg: 'bi', lc: 'VU' }, // Vanuatu (AIL)
  '679':   { mcc: '542', mnc: '01', lg: 'en', lc: 'FJ' }, // Fiji (Vodafone)
  '680':   { mcc: '552', mnc: '01', lg: 'en', lc: 'PW' }, // Palau (PNCC)
  '681':   { mcc: '543', mnc: '01', lg: 'fr', lc: 'WF' }, // Wallis and Futuna (Manuia)
  '682':   { mcc: '548', mnc: '01', lg: 'en', lc: 'CK' }, // Cook Islands (Vodafone)
  '683':   { mcc: '555', mnc: '01', lg: 'en', lc: 'NU' }, // Niue (Telecom Niue)
  '685':   { mcc: '549', mnc: '01', lg: 'en', lc: 'WS' }, // Samoa (Digicel)
  '686':   { mcc: '545', mnc: '01', lg: 'en', lc: 'KI' }, // Kiribati (Kiribati - ATH)
  '687':   { mcc: '546', mnc: '01', lg: 'fr', lc: 'NC' }, // New Caledonia (Mobilis)
  '688':   { mcc: '553', mnc: '01', lg: 'en', lc: 'TV' }, // Tuvalu (TTC)
  '689':   { mcc: '547', mnc: '05', lg: 'fr', lc: 'PF' }, // French Polynesia (Ora)
  '690':   { mcc: '554', mnc: '01', lg: 'en', lc: 'TK' }, // Tokelau (Teletok)
  '691':   { mcc: '550', mnc: '01', lg: 'en', lc: 'FM' }, // Micronesia (FSMTC)
  '692':   { mcc: '551', mnc: '01', lg: 'en', lc: 'MH' }, // Marshall Islands (Marshall Islands N)
  '850':   { mcc: '467', mnc: '05', lg: 'ko', lc: 'KP' }, // North Korea (Koryolink)
  '852':   { mcc: '454', mnc: '00', lg: 'en', lc: 'HK' }, // Hong Kong (1O1O / One2Free / )
  '853':   { mcc: '455', mnc: '00', lg: 'pt', lc: 'MO' }, // Macau (SmarTone)
  '855':   { mcc: '456', mnc: '01', lg: 'km', lc: 'KH' }, // Cambodia (Cellcard)
  '856':   { mcc: '457', mnc: '01', lg: 'lo', lc: 'LA' }, // Laos (LaoTel)
  '886':   { mcc: '466', mnc: '01', lg: 'zh', lc: 'TW' }, // Taiwan (FarEasTone)
  '960':   { mcc: '472', mnc: '01', lg: 'dv', lc: 'MV' }, // Maldives (Dhiraagu)
  '961':   { mcc: '415', mnc: '01', lg: 'ar', lc: 'LB' }, // Lebanon (Alfa)
  '962':   { mcc: '416', mnc: '01', lg: 'ar', lc: 'JO' }, // Jordan (zain JO)
  '963':   { mcc: '417', mnc: '01', lg: 'ar', lc: 'SY' }, // Syria (Syriatel)
  '964':   { mcc: '418', mnc: '00', lg: 'ar', lc: 'IQ' }, // Iraq (Asia Cell)
  '965':   { mcc: '419', mnc: '02', lg: 'ar', lc: 'KW' }, // Kuwait (zain KW)
  '967':   { mcc: '421', mnc: '01', lg: 'ar', lc: 'YE' }, // Yemen (SabaFon)
  '968':   { mcc: '422', mnc: '02', lg: 'ar', lc: 'OM' }, // Oman (Omantel)
  '970':   { mcc: '425', mnc: '05', lg: 'ar', lc: 'PS' }, // Palestine (Jawwal)
  '973':   { mcc: '426', mnc: '01', lg: 'ar', lc: 'BH' }, // Bahrain (Batelco)
  '974':   { mcc: '427', mnc: '01', lg: 'ar', lc: 'QA' }, // Qatar (Ooredoo)
  '975':   { mcc: '402', mnc: '11', lg: 'dz', lc: 'BT' }, // Bhutan (B-Mobile)
  '976':   { mcc: '428', mnc: '88', lg: 'mn', lc: 'MN' }, // Mongolia (Unitel)
  '977':   { mcc: '429', mnc: '01', lg: 'ne', lc: 'NP' }, // Nepal (Namaste / NT Mobil)
  '992':   { mcc: '436', mnc: '01', lg: 'ru', lc: 'TJ' }, // Tajikistan (Tcell)
  '993':   { mcc: '438', mnc: '02', lg: 'ru', lc: 'TM' }, // Turkmenistan (TM-Cell)
  '994':   { mcc: '400', mnc: '01', lg: 'az', lc: 'AZ' }, // Azerbaijan (Azercell)
  '995':   { mcc: '282', mnc: '01', lg: 'ka', lc: 'GE' }, // Georgia (Geocell)
  '996':   { mcc: '437', mnc: '01', lg: 'ky', lc: 'KG' }, // Kyrgyzstan (Beeline)
  '998':   { mcc: '434', mnc: '03', lg: 'ru', lc: 'UZ' }, // Uzbekistan (UzMobile)
};

// The name each operator of COUNTRY_META puts on its SIM and its network, by
// MCC-MNC. One left out is one whose name is not certain: it is sent empty.
const OPERATOR_NAMES = {
  '310-410': 'AT&T', '250-1': 'MTS', '602-1': 'Orange', '655-10': 'MTN',
  '202-1': 'Cosmote', '204-4': 'Vodafone', '206-1': 'Proximus',
  '208-1': 'Orange', '214-1': 'Vodafone', '216-1': 'Yettel HU', '222-1': 'TIM',
  '226-10': 'Orange', '228-1': 'Swisscom', '232-1': 'A1', '234-30': 'EE',
  '238-1': 'TDC', '240-1': 'Telia', '242-1': 'Telenor', '260-1': 'Plus',
  '262-1': 'Telekom', '716-10': 'Claro', '334-20': 'Telcel',
  '722-310': 'Claro', '724-5': 'Claro', '730-1': 'entel', '732-101': 'Claro',
  '734-4': 'Movistar', '502-12': 'Maxis', '505-1': 'Telstra',
  '510-1': 'Indosat Ooredoo Hutchison', '530-1': 'Vodafone',
  '525-1': 'SingTel', '520-1': 'AIS', '440-10': 'NTT docomo',
  '450-5': 'SKTelecom', '452-1': 'MobiFone', '460-0': 'China Mobile',
  '286-1': 'Turkcell', '404-20': 'Vi India', '410-1': 'Jazz', '412-1': 'AWCC',
  '413-2': 'Dialog', '414-1': 'MPT', '432-11': 'IR-MCI', '604-1': 'IAM',
  '603-1': 'Mobilis', '605-2': 'Tunicell', '606-1': 'Madar',
  '621-20': 'Airtel', '639-2': 'Safaricom', '640-2': 'tiGO', '641-10': 'MTN',
  '268-1': 'Vodafone', '272-1': 'Vodafone', '244-3': 'DNA',
  '255-1': 'Vodafone', '230-1': 'T-Mobile', '420-1': 'STC',
  '424-2': 'Etisalat', '425-1': 'Partner', '470-1': 'Grameenphone',
  '368-1': 'CUBACEL', '659-2': 'MTN', '607-1': 'Gamcel', '608-1': 'Orange',
  '609-1': 'Mattel', '610-1': 'Malitel', '611-1': 'Orange', '612-2': 'Moov',
  '613-1': 'Telmob', '614-1': 'SahelCom', '615-1': 'Togo Cell',
  '617-1': 'my.t', '618-1': 'Lonestar Cell MTN', '619-1': 'Orange',
  '620-1': 'MTN', '622-1': 'Airtel', '623-1': 'Moov', '624-1': 'MTN',
  '625-1': 'CVMOVEL', '626-1': 'CSTmovel', '627-1': 'Orange',
  '628-1': 'Libertis', '629-1': 'Airtel', '630-1': 'Vodacom',
  '631-2': 'UNITEL', '632-1': 'Guinetel', '633-1': 'Cable & Wireless',
  '634-1': 'Zain SD', '635-10': 'MTN', '637-1': 'Telesom',
  '638-1': 'Evatis', '642-1': 'econet Leo', '643-1': 'mCel', '645-1': 'Airtel',
  '646-1': 'Airtel', '648-1': 'Net*One', '649-1': 'MTC', '650-1': 'TNM',
  '651-1': 'Vodacom', '652-1': 'Mascom', '654-1': 'HURI', '658-1': 'Sure',
  '657-1': 'Eritel', '363-1': 'SETAR', '288-1': 'Føroya Tele',
  '290-1': 'tusass', '266-1': 'GibTel', '270-1': 'POST', '274-1': 'Síminn',
  '276-1': 'ONE', '278-1': 'Epic', '280-1': 'Cytamobile-Vodafone',
  '284-1': 'A1 BG', '246-1': 'Telia', '247-1': 'LMT', '248-1': 'Telia',
  '259-1': 'Orange', '283-1': 'Beeline', '257-1': 'A1', '292-1': 'PRIMA',
  '220-1': 'Yettel', '297-1': 'One', '221-1': 'Vala', '219-1': 'HT HR',
  '218-3': 'HT-ERONET', '294-1': 'Telekom.mk', '231-1': 'Orange',
  '295-1': 'Swisscom', '750-1': 'Sure', '702-67': 'DigiCell', '704-1': 'Claro',
  '706-1': 'Claro', '708-1': 'Claro', '710-21': 'Claro', '712-1': 'Kölbi ICE',
  '714-1': 'Cable & Wireless', '308-1': 'Ameris', '372-2': 'Digicel',
  '736-1': 'Viva', '738-0': 'E-Networks', '740-0': 'Movistar',
  '340-1': 'Orange', '647-0': 'Orange', '302-720': 'Rogers', '330-110': 'Claro', '370-2': 'Claro',
  '338-50': 'Digicel', '374-12': 'bmobile', '364-39': 'BTC', '342-600': 'FLOW', '346-140': 'FLOW',
  '348-170': 'FLOW', '352-110': 'FLOW', '358-110': 'FLOW', '360-110': 'FLOW', '366-110': 'FLOW',
  '344-920': 'FLOW', '365-840': 'FLOW', '356-110': 'FLOW', '376-350': 'FLOW', '354-860': 'FLOW',
  '350-0': 'One', '401-2': 'Kcell', '310-32': 'IT&E Wireless', '310-110': 'IT&E Wireless', '544-11': 'Bluesky', '744-1': 'VOX', '746-2': 'Telesur', '748-1': 'Antel',
  '514-1': 'Telkomcel', '505-10': 'Norfolk Is.', '528-2': 'PCSB',
  '536-2': 'Digicel', '537-1': 'bmobile', '539-1': 'U-Call', '540-1': 'BREEZE',
  '541-0': 'AIL', '542-1': 'Vodafone', '552-1': 'PNCC', '543-1': 'Manuia',
  '548-1': 'Vodafone', '555-1': 'Telecom Niue', '549-1': 'Digicel',
  '545-1': 'Kiribati - ATH', '546-1': 'Mobilis', '553-1': 'TTC',
  '547-5': 'Ora', '467-5': 'Koryolink', '455-0': 'SmarTone',
  '456-1': 'Cellcard', '457-1': 'LaoTel', '466-1': 'FarEasTone',
  '472-1': 'Dhiraagu', '415-1': 'Alfa', '416-1': 'zain JO',
  '417-1': 'Syriatel', '418-0': 'Asia Cell', '419-2': 'zain KW',
  '421-1': 'SabaFon', '422-2': 'Omantel', '425-5': 'Jawwal',
  '426-1': 'Batelco', '427-1': 'Ooredoo', '402-11': 'B-Mobile',
  '428-88': 'Unitel', '436-1': 'Tcell', '438-2': 'TM-Cell',
  '400-1': 'Azercell', '282-1': 'Geocell', '437-1': 'Beeline',
  '434-3': 'UzMobile'
};

// +1 and +7 are shared: the country is in the digits after them.
const NANP_COUNTRIES = [
  { mcc: '302', mnc: '720', lg: 'en', lc: 'CA', areas: '204 226 236 249 250 257 263 273 289 306 343 354 365 367 368 382 ' +
    '387 403 416 418 428 431 437 438 450 460 468 474 506 514 519 548 579 581 584 587 600 604 613 622 633 639 647 672 683 705 709 ' +
    '742 753 778 780 782 807 819 825 867 873 879 902 905 942' },
  { mcc: '330', mnc: '110', lg: 'es', lc: 'PR', areas: '787 939' },
  { mcc: '370', mnc: '02',  lg: 'es', lc: 'DO', areas: '809 829 849' },
  { mcc: '338', mnc: '050', lg: 'en', lc: 'JM', areas: '876 658' },
  { mcc: '374', mnc: '12',  lg: 'en', lc: 'TT', areas: '868' },
  { mcc: '364', mnc: '39',  lg: 'en', lc: 'BS', areas: '242' },
  { mcc: '342', mnc: '600', lg: 'en', lc: 'BB', areas: '246' },
  { mcc: '346', mnc: '140', lg: 'en', lc: 'KY', areas: '345' },
  { mcc: '348', mnc: '170', lg: 'en', lc: 'VG', areas: '284' },
  { mcc: '350', mnc: '00',  lg: 'en', lc: 'BM', areas: '441' },
  { mcc: '352', mnc: '110', lg: 'en', lc: 'GD', areas: '473' },
  { mcc: '358', mnc: '110', lg: 'en', lc: 'LC', areas: '758' },
  { mcc: '360', mnc: '110', lg: 'en', lc: 'VC', areas: '784' },
  { mcc: '366', mnc: '110', lg: 'en', lc: 'DM', areas: '767' },
  { mcc: '344', mnc: '920', lg: 'en', lc: 'AG', areas: '268' },
  { mcc: '365', mnc: '840', lg: 'en', lc: 'AI', areas: '264' },
  { mcc: '356', mnc: '110', lg: 'en', lc: 'KN', areas: '869' },
  { mcc: '376', mnc: '350', lg: 'en', lc: 'TC', areas: '649' },
  { mcc: '354', mnc: '860', lg: 'en', lc: 'MS', areas: '664' },
  { mcc: '310', mnc: '410', lg: 'en', lc: 'VI', areas: '340' },
  { mcc: '310', mnc: '032', lg: 'en', lc: 'GU', areas: '671' },
  { mcc: '310', mnc: '110', lg: 'en', lc: 'MP', areas: '670' },
  { mcc: '544', mnc: '11',  lg: 'en', lc: 'AS', areas: '684' }
];
const NANP_BY_AREA = new Map();
for (const { areas, ...meta } of NANP_COUNTRIES) for (const a of areas.split(' ')) NANP_BY_AREA.set(a, meta);
const KAZAKHSTAN = { mcc: '401', mnc: '02', lg: 'ru', lc: 'KZ' };

function sharedCodeMeta(cc, phoneNumber) {
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  if (!digits.startsWith(cc)) return null;
  if (cc === '1') return NANP_BY_AREA.get(digits.slice(1, 4)) || null;
  if (cc === '7') return /^7[67]/.test(digits) ? KAZAKHSTAN : null;
  return null;
}

// Carrier metadata for a calling code: one operator per country (number
// portability makes guessing from the prefix worse). WA_SIM_MCC/WA_SIM_MNC or
// opts.simMcc/simMnc override it. MNC width is kept as given (10 ≠ 010).
function getCountryMeta(cc, opts) {
  const base = sharedCodeMeta(cc, opts && opts.phoneNumber) || COUNTRY_META[cc] || { mcc: '000', mnc: '000', lg: 'en', lc: 'US' };

  const mcc = (opts && opts.simMcc) || process.env.WA_SIM_MCC;
  const mnc = (opts && opts.simMnc) || process.env.WA_SIM_MNC;
  // lg/lc are the device's interface locale (language / country). They default
  // to the number's country, but a real handset can run any locale (the capture
  // device was a US number on a zh/CN phone), so allow an explicit override.
  const lg  = (opts && opts.lg) || process.env.WA_LG;
  const lc  = (opts && opts.lc) || process.env.WA_LC;
  if (!mcc && !mnc && !lg && !lc) return base;

  const out = Object.assign({}, base);
  if (mcc) out.mcc = String(mcc).trim();
  if (mnc) out.mnc = String(mnc).trim();
  if (lg)  out.lg  = String(lg).trim();
  if (lc)  out.lc  = String(lc).trim();
  return out;
}

// ---------- Phone number parsing ----------
// Like Java PhoneNumberUtil: cc (e.g. "40") and national number without leading zeros.

const THREE_DIGIT_CCS = new Set([
  '211','212','213','216','218','220','221','222','223','224','225','226',
  '227','228','229','230','231','232','233','234','235','236','237','238',
  '239','240','241','242','243','244','245','246','247','248','249','250',
  '251','252','253','254','255','256','257','258','260','261','262','263',
  '264','265','266','267','268','269','290','291','297','298','299','350',
  '351','352','353','354','355','356','357','358','359','370','371','372',
  '373','374','375','376','377','378','380','381','382','383','385','386',
  '387','389','420','421','423','500','501','502','503','504','505','506',
  '507','508','509','590','591','592','593','594','595','596','597','598',
  '599','670','672','673','674','675','676','677','678','679','680','681',
  '682','683','685','686','687','688','689','690','691','692','850','852',
  '853','855','856','880','886','960','961','962','963','964','965','966',
  '967','968','970','971','972','973','974','975','976','977','992','993',
  '994','995','996','998'
]);

const TWO_DIGIT_CCS = new Set([
  '20','27','30','31','32','33','34','36','39','40','41','43','44','45',
  '46','47','48','49','51','52','53','54','55','56','57','58','60','61',
  '62','63','64','65','66','81','82','84','86','90','91','92','93','94',
  '95','98'
]);

// Backstop: every code in COUNTRY_META must also be splittable.
for (const cc of Object.keys(COUNTRY_META)) {
  if      (cc.length === 3) THREE_DIGIT_CCS.add(cc);
  else if (cc.length === 2) TWO_DIGIT_CCS.add(cc);
}

function parsePhone(phoneNumber) {
  const str = String(phoneNumber).replace(/\D/g, '');

  const cc3 = str.slice(0, 3);
  if (THREE_DIGIT_CCS.has(cc3)) {
    return { cc: cc3, national: String(BigInt(str.slice(3))) };
  }

  const cc2 = str.slice(0, 2);
  if (TWO_DIGIT_CCS.has(cc2)) {
    return { cc: cc2, national: String(BigInt(str.slice(2))) };
  }

  const cc1 = str.slice(0, 1);
  return { cc: cc1, national: String(BigInt(str.slice(1))) };
}

export { COUNTRY_META, OPERATOR_NAMES, NANP_COUNTRIES, parsePhone, sharedCodeMeta, getCountryMeta };
