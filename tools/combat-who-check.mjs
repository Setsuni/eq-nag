/**
 * Fails when the combat parser handles /who lines wrongly: a normal or raid /who line must
 * verify the player with level and class, and an anonymous line must verify the player without
 * erasing a level or class that Nag already knows. Without this check, players who use /anon
 * can be counted as NPCs in Combat Statistics, or lose their class.
 *
 * Run from the repository root: node tools/combat-who-check.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire( import.meta.url );
const repositoryRoot = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );

// The parser needs Electron's ipcRenderer, which does not exist in plain Node.
const electronStub = { ipcRenderer: { on: () => { }, send: () => { }, invoke: () => new Promise( () => { } ) } };
const electronPath = require.resolve( 'electron' );
require.cache[ electronPath ] = { id: electronPath, filename: electronPath, loaded: true, exports: electronStub };

const { CombatParser } = require( path.join( repositoryRoot, 'src/electron/utilities/combat-parser.js' ) );

let failureCount = 0;
let checkCount = 0;










/**
 * Records one check and prints a line for each failure.
 *
 * @param {string} name What the check proves.
 * @param {boolean} passed True when the result is as expected.
 */
function check( name, passed ) {
    checkCount++;
    if ( passed !== true ) {
        failureCount++;
        console.error( `FAIL: ${name}` );
    }
}










/**
 * Builds a parser, feeds it the given log lines and returns it.
 *
 * @param {string[]} lines The log lines, without timestamp.
 * @param {Record<string, { level: number, className: string, raceName: string }>} knownPlayers
 *        Player information that Nag knows before the lines arrive.
 * @returns {CombatParser} The parser after it read the lines.
 */
function readLines( lines, knownPlayers ) {
    const parser = new CombatParser( 'Soandso', 'TestServer' );
    parser._myCharacters = [];
    Object.assign( parser._playerInfos, knownPlayers ?? {} );
    parser._updateEntityVerifications( lines, 'Soandso' );
    return parser;
}





const normalParser = readLines( [ '[130 Entrancer (Enchanter)] Burger (Gnome) <Some Guild> ZONE: Some zone (somewhere)' ] );
check( 'normal /who verifies the player', normalParser._verifiedPlayers.includes( 'Burger' ) );
check( 'normal /who keeps level', normalParser._playerInfos.Burger.level === 130 );
check( 'normal /who keeps class', normalParser._playerInfos.Burger.className === 'Enchanter' );
check( 'normal /who keeps race', normalParser._playerInfos.Burger.raceName === 'Gnome' );

const raidParser = readLines( [ '[60 Warlord (Warrior)] Soda (Group: 3)' ] );
check( 'raid /who verifies the player', raidParser._verifiedPlayers.includes( 'Soda' ) );
check( 'raid /who keeps class', raidParser._playerInfos.Soda.className === 'Warrior' );

const anonymousGuildParser = readLines( [ '[ANONYMOUS] Fries <Some Guild>' ] );
check( 'anonymous /who with guild verifies the player', anonymousGuildParser._verifiedPlayers.includes( 'Fries' ) );
check( 'anonymous /who creates unknown class', anonymousGuildParser._playerInfos.Fries.className === '' );
check( 'anonymous /who creates unknown level', anonymousGuildParser._playerInfos.Fries.level === 0 );

const anonymousPlainParser = readLines( [ '[ANONYMOUS] Fries' ] );
check( 'anonymous /who without guild verifies the player', anonymousPlainParser._verifiedPlayers.includes( 'Fries' ) );

const anonymousRaceParser = readLines( [ '[ANONYMOUS] Fries (Gnome) <Some Guild> ZONE: Some zone (somewhere)' ] );
check( 'anonymous /who with race verifies the player', anonymousRaceParser._verifiedPlayers.includes( 'Fries' ) );

const anonymousRaidParser = readLines( [ '[ANONYMOUS] Fries (Group: 1)' ] );
check( 'anonymous raid /who verifies the player', anonymousRaidParser._verifiedPlayers.includes( 'Fries' ) );

const offlineParser = readLines( [ 'OFFLINEMODE[ANONYMOUS] Fries <Some Guild>' ] );
check( 'anonymous /who with offline prefix verifies the player', offlineParser._verifiedPlayers.includes( 'Fries' ) );

const knownInfo = { level: 120, className: 'Wizard', raceName: 'Dark Elf' };
const knownParser = readLines( [ '[ANONYMOUS] Fries <Some Guild>' ], { Fries: { ...knownInfo } } );
check( 'known player stays verified', knownParser._verifiedPlayers.includes( 'Fries' ) );
check( 'known player keeps class', knownParser._playerInfos.Fries.className === 'Wizard' );
check( 'known player keeps level', knownParser._playerInfos.Fries.level === 120 );
check( 'known player keeps race', knownParser._playerInfos.Fries.raceName === 'Dark Elf' );

const npcParser = new CombatParser( 'Soandso', 'TestServer' );
npcParser._myCharacters = [];
npcParser._encounterStats = { npcs: [ 'Fries', 'a rat' ] };
npcParser._updateEntityVerifications( [ '[ANONYMOUS] Fries <Some Guild>' ], 'Soandso' );
check( 'anonymous player leaves the NPC list', npcParser._encounterStats.npcs.join( ',' ) === 'a rat' );

const sayParser = readLines( [ 'Soandso says, \'[ANONYMOUS] Fries\'' ] );
check( 'chat text does not verify a player', sayParser._verifiedPlayers.includes( 'Fries' ) === false );

const digitParser = readLines( [ '[ANONYMOUS] Fries2 <Some Guild>', '[ANONYMOUS] fries <Some Guild>' ] );
check( 'name with digit does not verify', digitParser._verifiedPlayers.includes( 'Fries2' ) === false );
check( 'lowercase name does not verify', digitParser._verifiedPlayers.includes( 'fries' ) === false );
check( 'bad names create no player information', Object.keys( digitParser._playerInfos ).length === 0 );

console.log( `${checkCount - failureCount} of ${checkCount} checks passed.` );
process.exit( failureCount === 0 ? 0 : 1 );
