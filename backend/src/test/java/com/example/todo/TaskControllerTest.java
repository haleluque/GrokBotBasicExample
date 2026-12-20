package com.example.todo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jayway.jsonpath.JsonPath;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class TaskControllerTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private MockMvc mvc;

    private void createTask(String title) throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated());
    }

    @Test
    void listIsEmptyAtStart() throws Exception {
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void createReturnsTheNewTask() throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Escribir tests\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("Escribir tests"))
            .andExpect(jsonPath("$.done").value(false));
    }

    private void assertCreateRejected(String body) throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void createRejectsEmptyTitle() throws Exception {
        assertCreateRejected("{\"title\":\"\"}");
    }

    @Test
    void createRejectsBlankTitle() throws Exception {
        assertCreateRejected("{\"title\":\"   \\t \"}");
    }

    @Test
    void createRejectsNullTitle() throws Exception {
        assertCreateRejected("{\"title\":null}");
    }

    @Test
    void createRejectsMissingTitle() throws Exception {
        assertCreateRejected("{}");
    }

    @Test
    void createTrimsSurroundingWhitespace() throws Exception {
        mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  Escribir tests \\t\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("Escribir tests"));
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$[0].title").value("Escribir tests"));
    }

    @Test
    void listReturnsTasksInCreationOrder() throws Exception {
        createTask("primera");
        createTask("segunda");

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].title").value("primera"))
            .andExpect(jsonPath("$[1].title").value("segunda"));
    }

    @Test
    void patchMarksTaskAsDone() throws Exception {
        createTask("hacer algo");

        mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.done").value(true));
    }

    @Test
    void patchMarksTaskAsNotDone() throws Exception {
        createTask("hacer algo");
        markDone(1);

        mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.done").value(false));
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].done").value(false));
    }

    @Test
    void patchUnknownTaskIsNotFound() throws Exception {
        mvc.perform(patch("/api/tasks/99")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void patchRejectsMissingDone() throws Exception {
        assertPatchRejectsMissingDoneLikePost("{}");
    }

    @Test
    void patchRejectsNullDone() throws Exception {
        assertPatchRejectsMissingDoneLikePost("{\"done\":null}");
    }

    @Test
    void patchRejectsTitleOnlyBody() throws Exception {
        assertPatchRejectsMissingDoneLikePost("{\"title\":\"x\"}");
    }

    private void assertPatchRejectsMissingDoneLikePost(String body) throws Exception {
        String createdAt = createAndReadCreatedAt("completada");
        markDone(1);

        MvcResult postError = mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isBadRequest())
            .andReturn();
        MvcResult patchError = mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isBadRequest())
            .andReturn();
        assertSameErrorFormat(postError, patchError);

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("completada"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").value(createdAt));
    }

    @Test
    void deleteRemovesTheTask() throws Exception {
        createTask("borrame");

        mvc.perform(delete("/api/tasks/1")).andExpect(status().isNoContent());
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void deleteUnknownTaskIsNotFound() throws Exception {
        mvc.perform(delete("/api/tasks/99")).andExpect(status().isNotFound());
    }

    @Test
    void deleteCompletedRemovesOnlyDoneTasks() throws Exception {
        String openCreatedAt = createAndReadCreatedAt("abierta");
        createTask("hecha");
        String otherOpenCreatedAt = createAndReadCreatedAt("otra abierta");
        markDone(2);

        mvc.perform(delete("/api/tasks/completed"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("abierta"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").value(openCreatedAt))
            .andExpect(jsonPath("$[1].id").value(3))
            .andExpect(jsonPath("$[1].title").value("otra abierta"))
            .andExpect(jsonPath("$[1].done").value(false))
            .andExpect(jsonPath("$[1].createdAt").value(otherOpenCreatedAt));

        mvc.perform(delete("/api/tasks/1")).andExpect(status().isNoContent());
        mvc.perform(delete("/api/tasks/99")).andExpect(status().isNotFound());
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(3))
            .andExpect(jsonPath("$[0].title").value("otra abierta"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").value(otherOpenCreatedAt));
    }

    @Test
    void deleteCompletedOnEmptyListReturnsNoContent() throws Exception {
        mvc.perform(delete("/api/tasks/completed"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void deleteCompletedLeavesOpenTasksUnchanged() throws Exception {
        String firstCreatedAt = createAndReadCreatedAt("primera");
        String secondCreatedAt = createAndReadCreatedAt("segunda");

        mvc.perform(delete("/api/tasks/completed"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("primera"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").value(firstCreatedAt))
            .andExpect(jsonPath("$[1].id").value(2))
            .andExpect(jsonPath("$[1].title").value("segunda"))
            .andExpect(jsonPath("$[1].done").value(false))
            .andExpect(jsonPath("$[1].createdAt").value(secondCreatedAt));
    }

    private void markDone(long id) throws Exception {
        mvc.perform(patch("/api/tasks/" + id)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isOk());
    }

    @Test
    void listFiltersOpenTasks() throws Exception {
        createTask("abierta");
        createTask("hecha");
        createTask("otra abierta");
        markDone(2);

        mvc.perform(get("/api/tasks").param("status", "open"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(header().doesNotExist("X-Page"))
            .andExpect(header().doesNotExist("X-Page-Size"))
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("abierta"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").exists())
            .andExpect(jsonPath("$[1].id").value(3))
            .andExpect(jsonPath("$[1].title").value("otra abierta"))
            .andExpect(jsonPath("$[1].done").value(false));
    }

    @Test
    void listFiltersDoneTasks() throws Exception {
        createTask("abierta");
        createTask("hecha");
        markDone(2);

        mvc.perform(get("/api/tasks").param("status", "done"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(2))
            .andExpect(jsonPath("$[0].title").value("hecha"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").exists());
    }

    @Test
    void listPaginatesAfterFiltering() throws Exception {
        createTask("a");
        createTask("b");
        createTask("c");
        createTask("d");
        markDone(2);
        markDone(4);

        mvc.perform(get("/api/tasks").param("status", "open").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("a"))
            .andExpect(jsonPath("$[0].done").value(false));

        mvc.perform(get("/api/tasks").param("status", "open").param("page", "1").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "2"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(3))
            .andExpect(jsonPath("$[0].title").value("c"));
    }

    @Test
    void listOpenPageReportsTotalOpenCount() throws Exception {
        createTask("abierta 1");
        createTask("hecha 1");
        createTask("abierta 2");
        createTask("hecha 2");
        createTask("abierta 3");
        markDone(2);
        markDone(4);

        mvc.perform(get("/api/tasks").param("status", "open").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "3"))
            .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void patchPendingMarksAllPendingTasksDone() throws Exception {
        String openCreatedAt = createAndReadCreatedAt("abierta");
        String doneCreatedAt = createAndReadCreatedAt("hecha");
        String otherOpenCreatedAt = createAndReadCreatedAt("otra abierta");
        markDone(2);

        mvc.perform(patch("/api/tasks/pending")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("abierta"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").value(openCreatedAt))
            .andExpect(jsonPath("$[1].id").value(2))
            .andExpect(jsonPath("$[1].title").value("hecha"))
            .andExpect(jsonPath("$[1].done").value(true))
            .andExpect(jsonPath("$[1].createdAt").value(doneCreatedAt))
            .andExpect(jsonPath("$[2].id").value(3))
            .andExpect(jsonPath("$[2].title").value("otra abierta"))
            .andExpect(jsonPath("$[2].done").value(true))
            .andExpect(jsonPath("$[2].createdAt").value(otherOpenCreatedAt));
    }

    @Test
    void patchPendingLeavesAlreadyDoneTasksUnchanged() throws Exception {
        String doneCreatedAt = createAndReadCreatedAt("ya hecha");
        markDone(1);
        String openCreatedAt = createAndReadCreatedAt("sigue abierta");

        mvc.perform(get("/api/tasks").param("status", "done"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1));

        mvc.perform(patch("/api/tasks/pending")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("ya hecha"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").value(doneCreatedAt))
            .andExpect(jsonPath("$[1].id").value(2))
            .andExpect(jsonPath("$[1].title").value("sigue abierta"))
            .andExpect(jsonPath("$[1].done").value(true))
            .andExpect(jsonPath("$[1].createdAt").value(openCreatedAt));
    }

    @Test
    void patchPendingWithNoPendingTasksReturnsNoContent() throws Exception {
        mvc.perform(patch("/api/tasks/pending")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));

        String createdAt = createAndReadCreatedAt("ya hecha");
        markDone(1);

        mvc.perform(patch("/api/tasks/pending")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("ya hecha"))
            .andExpect(jsonPath("$[0].done").value(true))
            .andExpect(jsonPath("$[0].createdAt").value(createdAt));
    }

    @Test
    void patchPendingRejectsMissingBody() throws Exception {
        assertPatchPendingRejectedLikePatchById(null, null);
    }

    @Test
    void patchPendingRejectsMissingDone() throws Exception {
        assertPatchPendingRejectedLikePatchById("{}", "{}");
    }

    @Test
    void patchPendingRejectsDoneFalse() throws Exception {
        assertPatchPendingRejectedLikePatchById("{\"done\":false}", "{}");
    }

    @Test
    void patchPendingRejectsDoneStringTrue() throws Exception {
        assertPatchPendingRejectedLikePatchById("{\"done\":\"true\"}", "{}");
    }

    @Test
    void patchPendingRejectsDoneNumberOne() throws Exception {
        assertPatchPendingRejectedLikePatchById("{\"done\":1}", "{}");
    }

    @Test
    void patchByIdStillWorksWhenPendingRouteExists() throws Exception {
        createTask("hacer algo");

        mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("hacer algo"))
            .andExpect(jsonPath("$.done").value(true));

        mvc.perform(patch("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.done").value(false));
        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].done").value(false));
    }

    private static MockHttpServletRequestBuilder patchRequest(String path, String body) {
        MockHttpServletRequestBuilder request = patch(path).contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            request = request.content(body);
        }
        return request;
    }

    private void assertPatchPendingRejectedLikePatchById(String pendingBody, String patchByIdBody) throws Exception {
        String createdAt = createAndReadCreatedAt("pendiente");

        MvcResult patchError = mvc.perform(patchRequest("/api/tasks/1", patchByIdBody))
            .andExpect(status().isBadRequest())
            .andReturn();
        MvcResult pendingError = mvc.perform(patchRequest("/api/tasks/pending", pendingBody))
            .andExpect(status().isBadRequest())
            .andReturn();
        assertSameErrorFormat(patchError, pendingError);

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("pendiente"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").value(createdAt));
    }

    @Test
    void deleteCompletedClearsDoneCountAndKeepsOpenCount() throws Exception {
        createTask("abierta 1");
        createTask("hecha 1");
        createTask("abierta 2");
        createTask("hecha 2");
        createTask("abierta 3");
        markDone(2);
        markDone(4);

        mvc.perform(delete("/api/tasks/completed")).andExpect(status().isNoContent());

        mvc.perform(get("/api/tasks").param("status", "done"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$.length()").value(0))
            .andExpect(content().json("[]"));

        mvc.perform(get("/api/tasks").param("status", "open").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(header().string("X-Total-Count", "3"));
    }

    @Test
    void listPagePastEndReturnsEmptyPage() throws Exception {
        createTask("solo");

        mvc.perform(get("/api/tasks").param("page", "3").param("size", "10"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(get("/api/tasks").param("page", "2147483647").param("size", "100"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void listRejectsOutOfRangeSizeAndPageWithoutSizeAndNegativePage() throws Exception {
        mvc.perform(get("/api/tasks").param("size", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("size", "101")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("page", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("page", "-1").param("size", "10")).andExpect(status().isBadRequest());

        mvc.perform(get("/api/tasks").param("size", "1"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/tasks").param("size", "100"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "0"))
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void listRejectsInvalidStatus() throws Exception {
        createTask("queda");

        mvc.perform(get("/api/tasks").param("status", "all")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", "")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", "OPEN")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tasks").param("status", " ")).andExpect(status().isBadRequest());

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Total-Count", "1"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].title").value("queda"));
    }

    @Test
    void putTrimsTitleAndReturnsAllFields() throws Exception {
        String createdAt = createAndReadCreatedAt("original");

        mvc.perform(put("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  Nuevo título \\t\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("Nuevo título"))
            .andExpect(jsonPath("$.done").value(false))
            .andExpect(jsonPath("$.createdAt").value(createdAt));
    }

    @Test
    void putRejectsEmptyTitle() throws Exception {
        assertPutRejectsTitleLikePost("{\"title\":\"\"}");
    }

    @Test
    void putRejectsBlankTitle() throws Exception {
        assertPutRejectsTitleLikePost("{\"title\":\"   \"}");
    }

    @Test
    void putRejectsMissingTitle() throws Exception {
        assertPutRejectsTitleLikePost("{}");
    }

    @Test
    void putUnknownTaskIsNotFound() throws Exception {
        mvc.perform(put("/api/tasks/99")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"no existe\"}"))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void putPreservesDoneAndCreatedAt() throws Exception {
        String openCreatedAt = createAndReadCreatedAt("abierta");
        String doneCreatedAt = createAndReadCreatedAt("hecha");
        markDone(2);

        mvc.perform(put("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"abierta editada\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("abierta editada"))
            .andExpect(jsonPath("$.done").value(false))
            .andExpect(jsonPath("$.createdAt").value(openCreatedAt));

        mvc.perform(put("/api/tasks/2")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  hecha editada  \"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(2))
            .andExpect(jsonPath("$.title").value("hecha editada"))
            .andExpect(jsonPath("$.done").value(true))
            .andExpect(jsonPath("$.createdAt").value(doneCreatedAt));
    }

    @Test
    void putSameTitleReturnsOk() throws Exception {
        String createdAt = createAndReadCreatedAt("igual");

        mvc.perform(put("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"igual\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(1))
            .andExpect(jsonPath("$.title").value("igual"))
            .andExpect(jsonPath("$.done").value(false))
            .andExpect(jsonPath("$.createdAt").value(createdAt));
    }

    @Test
    void putAllowsDuplicateTitle() throws Exception {
        createTask("compartido");
        String createdAt = createAndReadCreatedAt("otro");

        mvc.perform(put("/api/tasks/2")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"compartido\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(2))
            .andExpect(jsonPath("$.title").value("compartido"))
            .andExpect(jsonPath("$.done").value(false))
            .andExpect(jsonPath("$.createdAt").value(createdAt));

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("compartido"))
            .andExpect(jsonPath("$[1].id").value(2))
            .andExpect(jsonPath("$[1].title").value("compartido"));
    }

    private String createAndReadCreatedAt(String title) throws Exception {
        MvcResult created = mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        return JsonPath.read(created.getResponse().getContentAsString(), "$.createdAt");
    }

    private void assertPutRejectsTitleLikePost(String body) throws Exception {
        String createdAt = createAndReadCreatedAt("original");

        MvcResult postError = mvc.perform(post("/api/tasks")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isBadRequest())
            .andReturn();
        MvcResult putError = mvc.perform(put("/api/tasks/1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isBadRequest())
            .andReturn();
        assertSameErrorFormat(postError, putError);

        mvc.perform(get("/api/tasks"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(1))
            .andExpect(jsonPath("$[0].title").value("original"))
            .andExpect(jsonPath("$[0].done").value(false))
            .andExpect(jsonPath("$[0].createdAt").value(createdAt));
    }

    private static void assertSameErrorFormat(MvcResult expectedError, MvcResult actualError) throws Exception {
        assertEquals(expectedError.getResponse().getStatus(), actualError.getResponse().getStatus());
        assertEquals(mediaType(expectedError), mediaType(actualError));

        String expectedBody = expectedError.getResponse().getContentAsString();
        String actualBody = actualError.getResponse().getContentAsString();
        JsonNode expected = JSON.readTree(expectedBody);
        JsonNode actual = JSON.readTree(actualBody);
        assertEquals(fieldNames(expected), fieldNames(actual));
        for (String name : fieldNames(expected)) {
            if (!name.equals("timestamp") && !name.equals("path") && !name.equals("instance")) {
                assertEquals(expected.get(name), actual.get(name), name);
            }
        }
    }

    private static String mediaType(MvcResult result) {
        String contentType = result.getResponse().getContentType();
        if (contentType == null) {
            return null;
        }
        int separator = contentType.indexOf(';');
        return separator < 0 ? contentType : contentType.substring(0, separator);
    }

    private static Set<String> fieldNames(JsonNode node) {
        Set<String> names = new TreeSet<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }
}
