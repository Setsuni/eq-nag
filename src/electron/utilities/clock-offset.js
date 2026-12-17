/** A line this close to the wall clock, in milliseconds, is fresh: there is no offset to learn. */
const freshLimitMs = 15000;

/** Lines whose lag differs by less than this, in milliseconds, count as the same constant lag. */
const sameLagToleranceMs = 3000;

/** A constant lag must hold for this long on the wall clock before it is trusted as an offset. */
const steadyWindowMs = 10000;

/** A constant lag must also be seen on at least this many lines. */
const steadyMinimumLines = 3;

/** Real time zone differences come in steps of this size (15 minutes), in milliseconds. */
const zoneStepMs = 900000;





/**
 * Learns the constant difference between the clock in the log lines and Nag's own clock, so a time
 * zone data mismatch does not move every timer by an hour.
 *
 * EverQuest writes log lines in the Windows local time, but Nag turns that text into a point in
 * time with the time zone data bundled in Electron, which can be older than Windows' data.  After
 * a country changes its time zone rules, the two disagree by a constant, usually a whole hour.
 *
 * Only a lag that stays constant while the wall clock moves, and that is close to a multiple of 15
 * minutes, is an offset.  A backlog is read much faster than it was written, so its lag shrinks
 * from line to line.  A slow reader has a constant lag of a few seconds or minutes, which is not a
 * multiple of 15 minutes, so neither is learned.
 *
 * Example: the log says 10:00:00 while Nag's clock says 11:00:00.  Every live line arrives with a
 * lag of about 3,600,000 ms (1 hour plus 1 or 2 seconds of transit).  After 10 seconds and 3 lines
 * at that lag, the offset becomes exactly 3,600,000 ms, and a line stamped 10:00:20 is used as
 * 11:00:20.  A steady lag of 20 seconds is not near a multiple of 15 minutes, so it is ignored.
 */
class ClockOffsetTracker {

    /** The learned amount, in milliseconds, to add to a log line's time to get Nag's clock time. */
    offsetMs = 0;

    /** The lag of the lines being watched for a constant lag, or null when none is watched. */
    steadyLagMs = null;

    /** The wall clock time, in milliseconds, when the watched lag was first seen. */
    steadySinceMs = 0;

    /** How many lines had the watched lag. */
    steadyLineCount = 0;










    /** Forgets the learned offset, for example when another log file is opened. */
    reset() {
        this.offsetMs = 0;
        this.steadyLagMs = null;
        this.steadySinceMs = 0;
        this.steadyLineCount = 0;
    }










    /**
     * Looks at one live line and learns an offset when the lines show a constant lag.  This runs
     * for every log line, so it only does a few number comparisons.
     *
     * @param {number} logTimeMs The time of the log line, in milliseconds, before any correction.
     * @param {number} nowMs Nag's clock now, in milliseconds.
     * @returns {number} The offset, in milliseconds, to add to the line's time.
     */
    observe( logTimeMs, nowMs ) {
        const lagMs = nowMs - logTimeMs - this.offsetMs;

        if ( Number.isNaN( lagMs ) || Math.abs( lagMs ) <= freshLimitMs ) {
            this.steadyLagMs = null;
            return this.offsetMs;
        }

        if ( this.steadyLagMs === null || Math.abs( lagMs - this.steadyLagMs ) > sameLagToleranceMs ) {
            this.steadyLagMs = lagMs;
            this.steadySinceMs = nowMs;
            this.steadyLineCount = 1;
            return this.offsetMs;
        }

        this.steadyLineCount++;

        if ( nowMs - this.steadySinceMs >= steadyWindowMs && this.steadyLineCount >= steadyMinimumLines ) {
            // Store exactly the multiple: the seconds left over are the delay between the game
            // writing a line and Nag reading it, not part of the clock offset.
            const zoneMultipleMs = Math.round( lagMs / zoneStepMs ) * zoneStepMs;
            const isZoneOffset = zoneMultipleMs !== 0 && Math.abs( lagMs - zoneMultipleMs ) <= freshLimitMs;

            if ( isZoneOffset ) {
                this.offsetMs += zoneMultipleMs;
            }
            this.steadyLagMs = null;
        }

        return this.offsetMs;
    }
}





module.exports = {
    ClockOffsetTracker,
};
