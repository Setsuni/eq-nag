/** The most trigger names kept for one sound, so a widely used sound stays small to send. */
const maxTriggerNamesPerSound = 10;










/**
 * @typedef {object} TriggerForSoundUsage
 * @property {string} [name] The trigger name.
 * @property {{ audioFileId?: string, endingPlayAudioFileId?: string,
 *     endedPlayAudioFileId?: string }[]} [actions] The actions that can play a sound.
 */










/**
 * Counts, for every sound, the triggers that use it, in a single pass over the triggers.  A
 * trigger counts once for a sound even when several of its actions or fields use it.
 *
 * @param {TriggerForSoundUsage[]} triggers The triggers to read.
 * @returns {Map<string, { count: number, names: string[] }>} The usage by sound id.  Names are
 *     capped at maxTriggerNamesPerSound.
 */
function countSoundUsage( triggers ) {
    const usageBySoundId = new Map();

    for ( const trigger of triggers ?? [] ) {
        const soundIdsOfTrigger = new Set();
        for ( const action of trigger?.actions ?? [] ) {
            for ( const soundId of [ action?.audioFileId, action?.endingPlayAudioFileId, action?.endedPlayAudioFileId ] ) {
                if ( typeof soundId === 'string' && soundId.length > 0 ) {
                    soundIdsOfTrigger.add( soundId );
                }
            }
        }

        for ( const soundId of soundIdsOfTrigger ) {
            let usage = usageBySoundId.get( soundId );
            if ( usage === undefined ) {
                usage = { count: 0, names: [] };
                usageBySoundId.set( soundId, usage );
            }
            usage.count++;
            if ( usage.names.length < maxTriggerNamesPerSound ) {
                usage.names.push( typeof trigger.name === 'string' ? trigger.name : '' );
            }
        }
    }

    return usageBySoundId;
}










/**
 * Formats a size in bytes for people: bytes below 1 KB, then KB without decimals, then MB and GB
 * with one decimal (for example "48 KB" and "1.9 MB").
 *
 * @param {number} byteCount The size in bytes.
 * @returns {string} The size text.
 */
function formatByteSize( byteCount ) {
    if ( byteCount < 1024 ) {
        return `${byteCount} B`;
    }
    if ( byteCount < 1024 * 1024 ) {
        return `${Math.round( byteCount / 1024 )} KB`;
    }
    if ( byteCount < 1024 * 1024 * 1024 ) {
        return `${( byteCount / 1024 / 1024 ).toFixed( 1 )} MB`;
    }
    return `${( byteCount / 1024 / 1024 / 1024 ).toFixed( 1 )} GB`;
}










/**
 * Returns the format label of a sound from its file name, such as "MP3", or "?" when the name has
 * no extension.  The extension is used because the player goes by content and the stored name is
 * all the list can show without reading the file.
 *
 * @param {string} fileName The stored file name of the sound.
 * @returns {string} The upper case format label.
 */
function getSoundFormat( fileName ) {
    const dotIndex = typeof fileName === 'string' ? fileName.lastIndexOf( '.' ) : -1;
    if ( dotIndex < 0 || dotIndex === fileName.length - 1 ) {
        return '?';
    }
    return fileName.slice( dotIndex + 1 ).toUpperCase();
}










/**
 * Builds the rows of the Sounds page.  Only file sizes are read here; the page measures the
 * length of a sound later, one row at a time.
 *
 * @param {{ fileId: string, fileName: string, physicalName: string }[]} files The stored files.
 * @param {Map<string, { count: number, names: string[] }>} usageBySoundId The result of
 *     countSoundUsage.
 * @param {( file: object ) => number|null} getFileSize Returns the size of the file on disk, or
 *     null when it is missing or not in the sounds folder.
 * @returns {{ rows: object[], totalBytes: number, totalSizeText: string }} The rows, by name.
 */
function buildSoundLibrary( files, usageBySoundId, getFileSize ) {
    let totalBytes = 0;

    const rows = ( files ?? [] ).map( file => {
        const sizeBytes = getFileSize( file );
        const usage = usageBySoundId.get( file.fileId );
        const fileName = typeof file.fileName === 'string' ? file.fileName : '';
        const format = getSoundFormat( fileName );
        if ( sizeBytes !== null ) {
            totalBytes += sizeBytes;
        }

        return {
            fileId: file.fileId,
            name: format === '?' ? fileName : fileName.slice( 0, fileName.length - format.length - 1 ),
            format: format,
            sizeBytes: sizeBytes,
            sizeText: sizeBytes === null ? 'Missing' : formatByteSize( sizeBytes ),
            usedByCount: usage?.count ?? 0,
            usedByNames: usage?.names ?? [],
            canPlay: sizeBytes !== null,
        };
    } );

    rows.sort( ( a, b ) => a.name.localeCompare( b.name, undefined, { sensitivity: 'base' } ) );

    return { rows: rows, totalBytes: totalBytes, totalSizeText: formatByteSize( totalBytes ) };
}










module.exports = { maxTriggerNamesPerSound, countSoundUsage, formatByteSize, getSoundFormat, buildSoundLibrary };
