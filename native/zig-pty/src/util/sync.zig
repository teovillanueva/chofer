//! Synchronization primitives wrapping pthreads
//! Zig 0.16 removed std.Thread.Mutex/Condition; this module provides
//! compatible replacements using libc pthreads (already linked).

const std = @import("std");
const c = @cImport({
    @cInclude("pthread.h");
    @cInclude("errno.h");
    @cInclude("time.h");
    @cInclude("unistd.h");
});

/// Sleep for the given number of nanoseconds (replaces std.Thread.sleep)
pub fn sleep(ns: u64) void {
    var req = c.struct_timespec{
        .tv_sec = @intCast(ns / std.time.ns_per_s),
        .tv_nsec = @intCast(ns % std.time.ns_per_s),
    };
    while (c.nanosleep(&req, &req) != 0) {
        // EINTR: interrupted, retry with remaining time
    }
}

const UNINIT: u8 = 0;
const INITIALIZING: u8 = 1;
const READY: u8 = 2;

pub const Mutex = struct {
    inner: c.pthread_mutex_t,
    state: std.atomic.Value(u8),

    // On macOS, zero-initialized pthread_mutex_t is NOT equivalent to
    // PTHREAD_MUTEX_INITIALIZER (which sets __sig = 0x32AAABA7).
    // We use lazy init via pthread_mutex_init() on first use.
    pub const init: Mutex = .{
        .inner = std.mem.zeroes(c.pthread_mutex_t),
        .state = std.atomic.Value(u8).init(UNINIT),
    };

    fn ensureInit(m: *Mutex) void {
        if (m.state.load(.acquire) == READY) return;

        if (m.state.cmpxchgStrong(UNINIT, INITIALIZING, .acq_rel, .acquire) == null) {
            // We won the race — initialize the mutex
            _ = c.pthread_mutex_init(&m.inner, null);
            m.state.store(READY, .release);
        } else {
            // Another thread is initializing, spin until ready
            while (m.state.load(.acquire) != READY) {}
        }
    }

    pub fn lock(m: *Mutex) void {
        m.ensureInit();
        const rc = c.pthread_mutex_lock(&m.inner);
        std.debug.assert(rc == 0);
    }

    pub fn unlock(m: *Mutex) void {
        const rc = c.pthread_mutex_unlock(&m.inner);
        std.debug.assert(rc == 0);
    }

    pub fn tryLock(m: *Mutex) bool {
        m.ensureInit();
        return c.pthread_mutex_trylock(&m.inner) == 0;
    }
};

pub const Condition = struct {
    inner: c.pthread_cond_t,
    state: std.atomic.Value(u8),

    // Same issue as Mutex — macOS needs pthread_cond_init().
    pub const init: Condition = .{
        .inner = std.mem.zeroes(c.pthread_cond_t),
        .state = std.atomic.Value(u8).init(UNINIT),
    };

    fn ensureInit(cond: *Condition) void {
        if (cond.state.load(.acquire) == READY) return;

        if (cond.state.cmpxchgStrong(UNINIT, INITIALIZING, .acq_rel, .acquire) == null) {
            _ = c.pthread_cond_init(&cond.inner, null);
            cond.state.store(READY, .release);
        } else {
            while (cond.state.load(.acquire) != READY) {}
        }
    }

    pub fn signal(cond: *Condition) void {
        cond.ensureInit();
        const rc = c.pthread_cond_signal(&cond.inner);
        std.debug.assert(rc == 0);
    }

    pub fn broadcast(cond: *Condition) void {
        cond.ensureInit();
        const rc = c.pthread_cond_broadcast(&cond.inner);
        std.debug.assert(rc == 0);
    }

    pub fn wait(cond: *Condition, mutex: *Mutex) void {
        cond.ensureInit();
        const rc = c.pthread_cond_wait(&cond.inner, &mutex.inner);
        std.debug.assert(rc == 0);
    }

    pub fn timedWait(cond: *Condition, mutex: *Mutex, timeout_ns: u64) error{Timeout}!void {
        cond.ensureInit();
        var ts: c.struct_timespec = undefined;
        _ = c.clock_gettime(c.CLOCK_REALTIME, &ts);

        const ns_total: u64 = @intCast(ts.tv_nsec);
        const added = ns_total + timeout_ns;
        ts.tv_sec += @intCast(added / std.time.ns_per_s);
        ts.tv_nsec = @intCast(added % std.time.ns_per_s);

        const rc = c.pthread_cond_timedwait(&cond.inner, &mutex.inner, &ts);
        if (rc == c.ETIMEDOUT) return error.Timeout;
        std.debug.assert(rc == 0);
    }
};
