import { Directive, ElementRef, EventEmitter, NgZone, OnDestroy, OnInit, Output } from '@angular/core';

/**
 * Emits once, the first time the element scrolls into view.  The Sounds page uses it to measure the
 * length of a sound only when its row is shown, instead of opening every file when the page opens.
 */
@Directive( {
    selector: '[appWhenVisible]',
} )
export class WhenVisibleDirective implements OnInit, OnDestroy {

    @Output() public appWhenVisible: EventEmitter<void> = new EventEmitter<void>();

    private observer: IntersectionObserver | null = null;

    constructor(
        private readonly elementRef: ElementRef<HTMLElement>,
        private readonly ngZone: NgZone,
    ) { }

    ngOnInit(): void {
        this.observer = new IntersectionObserver( entries => {
            if ( entries.some( entry => entry.isIntersecting ) ) {
                this.observer?.disconnect();
                this.ngZone.run( () => this.appWhenVisible.emit() );
            }
        } );
        this.observer.observe( this.elementRef.nativeElement );
    }

    ngOnDestroy(): void {
        this.observer?.disconnect();
    }

}
