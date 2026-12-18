package com.example.todo;

import java.time.Instant;

public record Task(long id, String title, boolean done, Instant createdAt) {

    public Task withDone(boolean done) {
        return new Task(id, title, done, createdAt);
    }

    public Task withTitle(String title) {
        return new Task(id, title, done, createdAt);
    }
}
