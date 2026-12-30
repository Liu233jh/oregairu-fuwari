/** Latest user intent wins. A stale download may finish, but can never be committed. */
export class LatestIntent<T> {
	private sequence = 0;
	private pending: { id: number; value: T } | null = null;
	request(value: T) {
		const id = ++this.sequence;
		this.pending = { id, value };
		return id;
	}
	take() {
		const next = this.pending;
		this.pending = null;
		return next;
	}
	get hasPending() { return this.pending !== null; }
	isCurrent(id: number) { return this.sequence === id; }
	invalidate() {
		this.sequence++;
		this.pending = null;
	}
}
