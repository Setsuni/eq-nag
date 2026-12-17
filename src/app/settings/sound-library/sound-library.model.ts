/**
 * One stored sound on the Sounds page, as built by the main process.
 */
export interface ISoundLibraryRow {
    fileId: string;
    name: string;
    format: string;
    sizeBytes: number | null;
    sizeText: string;
    usedByCount: number;
    usedByNames: string[];
    canPlay: boolean;
}










/**
 * The Sounds page data: the rows and the total size of all stored sounds.
 */
export interface ISoundLibrary {
    rows: ISoundLibraryRow[];
    totalBytes: number;
    totalSizeText: string;
}
