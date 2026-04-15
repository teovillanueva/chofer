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

pub const Mutex = struct {
    inner: c.pthread_mutex_t,

    // Zero-initialized pthread_mutex_t is equivalent to PTHREAD_MUTEX_INITIALIZER on POSIX
    pub const init: Mutex = .{ .inner = std.mem.zeroes(c.pthread_mutex_t) };

    pub fn lock(m: *Mutex) void {
        const rc = c.pthread_mutex_lock(&m.inner);
        std.debug.assert(rc == 0);
    }

    pub fn unlock(m: *Mutex) void {
        const rc = c.pthread_mutex_unlock(&m.inner);
        std.debug.assert(rc == 0);
    }

    pub fn tryLock(m: *Mutex) bool {
        return c.pthread_mutex_trylock(&m.inner) == 0;
    }
};

pub const Condition = struct {
    inner: c.pthread_cond_t,

    // Zero-initialized pthread_cond_t is equivalent to PTHREAD_COND_INITIALIZER on POSIX
    pub const init: Condition = .{ .inner = std.mem.zeroes(c.pthread_cond_t) };

    pub fn signal(cond: *Condition) void {
        const rc = c.pthread_cond_signal(&cond.inner);
        std.debug.assert(rc == 0);
    }

    pub fn broadcast(cond: *Condition) void {
        const rc = c.pthread_cond_broadcast(&cond.inner);
        std.debug.assert(rc == 0);
    }

    pub fn wait(cond: *Condition, mutex: *Mutex) void {
        const rc = c.pthread_cond_wait(&cond.inner, &mutex.inner);
        std.debug.assert(rc == 0);
    }

    pub fn timedWait(cond: *Condition, mutex: *Mutex, timeout_ns: u64) error{Timeout}!void {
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
