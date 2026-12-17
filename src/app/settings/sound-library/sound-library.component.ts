import { Component, OnDestroy, OnInit } from '@angular/core';
import { IpcService } from 'src/app/ipc.service';
import { ISoundLibrary, ISoundLibraryRow } from './sound-library.model';

/** How long one length probe may take before the sound shows no length. */
const lengthProbeTimeoutMs = 5000;

/** Sound lengths in seconds, kept while the page is open; null when the length is unreadable. */
type LengthBySoundId = Map<string, number | null>;

/**
 * The Sounds page in Settings: a read only list of the stored sounds with their format, size,
 * length and the number of triggers that use each one.  It never changes a sound or a trigger.
 */
@Component( {
    selector: 'app-sound-library',
    templateUrl: './sound-library.component.html',
    styleUrls: [ './sound-library.component.scss' ],
} )
export class SoundLibraryComponent implements OnInit, OnDestroy {

    public library: ISoundLibrary | null = null;
    public loadFailed: boolean = false;
    public showUnusedOnly: boolean = false;
    public sortBySize: boolean = false;
    public playingSoundId: string | null = null;
    public readonly lengthBySoundId: LengthBySoundId = new Map<string, number | null>();

    private readonly soundIdsWaitingForLength: string[] = [];
    private isMeasuringLength: boolean = false;
    private isDestroyed: boolean = false;
    private lastUrlRequest: Promise<unknown> = Promise.resolve();
    private player: HTMLAudioElement | null = null;

    constructor(
        private readonly ipcService: IpcService,
    ) { }

    ngOnInit(): void {
        this.ipcService.getSoundLibrary().subscribe( {
            next: library => {
                this.library = library;
            },
            error: () => {
                this.loadFailed = true;
            },
        } );
    }

    ngOnDestroy(): void {
        this.isDestroyed = true;
        this.stopPlaying();
    }










    /**
     * Returns the number of sounds no trigger uses.
     */
    public get unusedCount(): number {
        return this.library?.rows.filter( row => row.usedByCount === 0 ).length ?? 0;
    }










    /**
     * Returns the rows to show: filtered by the chip that is on and sorted by name (the order the
     * main process sends them in) or by size, largest first.
     */
    public get visibleRows(): ISoundLibraryRow[] {
        let rows = this.library?.rows ?? [];
        if ( this.showUnusedOnly ) {
            rows = rows.filter( row => row.usedByCount === 0 );
        }
        if ( this.sortBySize ) {
            rows = [ ...rows ].sort( ( a, b ) => ( b.sizeBytes ?? -1 ) - ( a.sizeBytes ?? -1 ) );
        }
        return rows;
    }










    /**
     * Chooses which chip is on.
     *
     * @param showUnusedOnly True for the "Unused" chip, false for "All".
     */
    public setFilter( showUnusedOnly: boolean ): void {
        this.showUnusedOnly = showUnusedOnly;
    }










    /**
     * Switches between sorting by name and sorting by size.
     *
     * @param sortBySize True to sort by size, false to sort by name.
     */
    public setSortBySize( sortBySize: boolean ): void {
        this.sortBySize = sortBySize;
    }










    /**
     * Returns the text for the length column of a row.
     *
     * @param row The sound row.
     */
    public getLengthText( row: ISoundLibraryRow ): string {
        if ( !row.canPlay ) {
            return '-';
        }
        if ( !this.lengthBySoundId.has( row.fileId ) ) {
            return '...';
        }
        const lengthSeconds = this.lengthBySoundId.get( row.fileId );
        return lengthSeconds === null ? '-' : `${lengthSeconds.toFixed( 1 )} s`;
    }










    /**
     * Returns the text for the "Used by" column of a row.
     *
     * @param row The sound row.
     */
    public getUsedByText( row: ISoundLibraryRow ): string {
        if ( row.usedByCount === 0 ) {
            return 'Not used';
        }
        return row.usedByCount === 1 ? '1 trigger' : `${row.usedByCount} triggers`;
    }










    /**
     * Returns the hover text that names the triggers that use a sound.  The names come from shared
     * packages, so they are only ever shown as text.
     *
     * @param row The sound row.
     */
    public getUsedByTooltip( row: ISoundLibraryRow ): string {
        if ( row.usedByCount === 0 ) {
            return '';
        }
        const hiddenCount = row.usedByCount - row.usedByNames.length;
        const more = hiddenCount > 0 ? `\nand ${hiddenCount} more` : '';
        return `${row.usedByNames.join( '\n' )}${more}`;
    }










    /**
     * Queues the length measurement of a row that has just scrolled into view.
     *
     * @param row The sound row that became visible.
     */
    public onRowVisible( row: ISoundLibraryRow ): void {
        if ( !row.canPlay || this.lengthBySoundId.has( row.fileId ) || this.soundIdsWaitingForLength.includes( row.fileId ) ) {
            return;
        }
        this.soundIdsWaitingForLength.push( row.fileId );
        this.measureNextLength();
    }










    /**
     * Plays a sound, or stops it when it is the one that is playing.  Only one preview plays at a
     * time.
     *
     * @param row The sound row.
     */
    public togglePreview( row: ISoundLibraryRow ): void {
        if ( this.playingSoundId === row.fileId ) {
            this.stopPlaying();
            return;
        }
        this.stopPlaying();

        this.requestUrl( row.fileId ).then( url => {
            if ( !url || this.isDestroyed ) {
                return;
            }
            const player = new Audio( url );
            player.onended = () => {
                if ( this.player === player ) {
                    this.stopPlaying();
                }
            };
            player.onerror = () => {
                if ( this.player === player ) {
                    this.stopPlaying();
                }
            };
            this.player = player;
            this.playingSoundId = row.fileId;
            player.play().catch( () => {
                if ( this.player === player ) {
                    this.stopPlaying();
                }
            } );
        } );
    }










    /**
     * Tracks rows by sound id so the list keeps its elements when the filter or sort changes.
     *
     * @param index The position of the row.
     * @param row The sound row.
     */
    public trackByFileId( index: number, row: ISoundLibraryRow ): string {
        return row.fileId;
    }










    /**
     * Asks the main process for the file URL of a sound, one request at a time.  The reply of
     * "audio-file:get:url" carries no request id, so two requests at once would both receive the
     * first reply and a preview could play the sound that is being measured.
     *
     * @param fileId The id of the sound.
     * @returns The URL, or an empty value when the sound is unknown.
     */
    private requestUrl( fileId: string ): Promise<string> {
        const request = this.lastUrlRequest.then( () => this.ipcService.getAudioFileUrl( fileId ).toPromise() );
        this.lastUrlRequest = request.catch( () => undefined );
        return request;
    }










    /**
     * Stops the preview that is playing, if any.
     */
    private stopPlaying(): void {
        if ( this.player ) {
            this.player.onended = null;
            this.player.onerror = null;
            this.player.pause();
            this.player = null;
        }
        this.playingSoundId = null;
    }










    /**
     * Measures the length of the next queued sound.  One sound is measured at a time so a long list
     * never opens many files at once; only the file header is read (preload "metadata").
     */
    private measureNextLength(): void {
        if ( this.isMeasuringLength || this.isDestroyed ) {
            return;
        }
        const fileId = this.soundIdsWaitingForLength.shift();
        if ( fileId === undefined ) {
            return;
        }

        this.isMeasuringLength = true;
        let probe: HTMLAudioElement | null = null;
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let isFinished = false;
        // Releases the element so nothing keeps the file open, whatever the outcome was.
        const finish = ( lengthSeconds: number | null ): void => {
            if ( isFinished ) {
                return;
            }
            isFinished = true;
            if ( timeoutId !== null ) {
                clearTimeout( timeoutId );
            }
            if ( probe ) {
                probe.onloadedmetadata = null;
                probe.onerror = null;
                probe.removeAttribute( 'src' );
                probe.load();
            }
            this.lengthBySoundId.set( fileId, lengthSeconds );
            this.isMeasuringLength = false;
            this.measureNextLength();
        };

        // A file that fires neither event must not stall the sounds queued behind it.
        timeoutId = setTimeout( () => finish( null ), lengthProbeTimeoutMs );

        this.requestUrl( fileId ).then( url => {
            if ( isFinished ) {
                return;
            }
            if ( !url ) {
                finish( null );
                return;
            }
            probe = new Audio();
            probe.preload = 'metadata';
            const probeElement = probe;
            probe.onloadedmetadata = () => {
                // Some formats report Infinity until they are decoded; those show no length.
                finish( Number.isFinite( probeElement.duration ) ? probeElement.duration : null );
            };
            probe.onerror = () => finish( null );
            probe.src = url;
        } );
    }

}
