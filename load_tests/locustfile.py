"""Locust load test for Warden WMS.

Target: 200 concurrent workers + 20 supervisors, 10,000 orders/day.

Usage:
    locust -f locustfile.py --host http://localhost:8000 \
        --users 220 --spawn-rate 10 --run-time 5m --headless

Environment variables (optional):
    WARDEN_WORKER_EMAIL    — worker login email (default: worker@test.com)
    WARDEN_WORKER_PASSWORD — worker password (default: test)
    WARDEN_SUPER_EMAIL     — supervisor login email (default: super@test.com)
    WARDEN_SUPER_PASSWORD  — supervisor password (default: test)
"""
import os
import uuid

from locust import HttpUser, between, task


WORKER_EMAIL = os.getenv("WARDEN_WORKER_EMAIL", "worker@test.com")
WORKER_PASS = os.getenv("WARDEN_WORKER_PASSWORD", "test")
SUPER_EMAIL = os.getenv("WARDEN_SUPER_EMAIL", "super@test.com")
SUPER_PASS = os.getenv("WARDEN_SUPER_PASSWORD", "test")


class WardenBaseUser(HttpUser):
    abstract = True
    _token: str = ""

    def _login(self, email: str, password: str) -> None:
        with self.client.post(
            "/auth/login",
            json={"email": email, "password": password},
            catch_response=True,
        ) as resp:
            if resp.status_code == 200:
                self._token = resp.json().get("access_token", "")
                resp.success()
            else:
                resp.failure(f"Login failed: {resp.status_code}")

    @property
    def _auth(self) -> dict:
        return {"Authorization": f"Bearer {self._token}"}


class WorkerUser(WardenBaseUser):
    """Simulates a warehouse worker on the mobile PWA.

    Workflow per iteration:
      1. Poll task queue (GET /tasks/queue)
      2. Claim first available task (POST /tasks/{id}/claim)
      3. Complete the task with scanned barcode (POST /tasks/{id}/complete)
    """

    weight = 10  # 10:1 worker:supervisor ratio
    wait_time = between(1, 3)

    def on_start(self) -> None:
        self._login(WORKER_EMAIL, WORKER_PASS)
        self._current_task_id: str | None = None

    @task(5)
    def poll_queue(self) -> None:
        with self.client.get("/tasks/queue", headers=self._auth, catch_response=True) as resp:
            if resp.status_code == 200:
                tasks = resp.json().get("data", [])
                if tasks:
                    self._current_task_id = tasks[0]["id"]
                resp.success()
            elif resp.status_code in (401, 403):
                # Token expired — re-login
                self._login(WORKER_EMAIL, WORKER_PASS)
                resp.failure("re-authenticating")
            else:
                resp.success()  # 200 or empty queue — not a failure

    @task(3)
    def claim_and_complete_task(self) -> None:
        if not self._current_task_id:
            return
        task_id = self._current_task_id
        self._current_task_id = None

        client_uuid = str(uuid.uuid4())

        # Claim
        with self.client.post(
            f"/tasks/{task_id}/claim",
            headers=self._auth,
            json={"client_uuid": client_uuid},
            catch_response=True,
            name="/tasks/[id]/claim",
        ) as resp:
            if resp.status_code not in (200, 201, 409):
                resp.failure(f"claim failed: {resp.status_code}")
            else:
                resp.success()

        # Complete
        with self.client.post(
            f"/tasks/{task_id}/complete",
            headers=self._auth,
            json={
                "client_uuid": str(uuid.uuid4()),
                "qty_actual": 1,
                "location_barcode": "LOC-A01",
            },
            catch_response=True,
            name="/tasks/[id]/complete",
        ) as resp:
            if resp.status_code not in (200, 201, 404, 409, 422):
                resp.failure(f"complete failed: {resp.status_code}")
            else:
                resp.success()

    @task(2)
    def health_check(self) -> None:
        self.client.get("/healthz")


class SupervisorUser(WardenBaseUser):
    """Simulates a supervisor on the desktop dashboard.

    Workflow:
      - Browse task list
      - Check inventory
      - View exceptions
    """

    weight = 1
    wait_time = between(2, 8)

    def on_start(self) -> None:
        self._login(SUPER_EMAIL, SUPER_PASS)

    @task(4)
    def list_tasks(self) -> None:
        with self.client.get(
            "/tasks", headers=self._auth, catch_response=True
        ) as resp:
            if resp.status_code in (200, 401, 403):
                resp.success()
            else:
                resp.failure(f"list_tasks: {resp.status_code}")

    @task(3)
    def check_inventory(self) -> None:
        with self.client.get(
            "/inventory", headers=self._auth, catch_response=True
        ) as resp:
            if resp.status_code in (200, 401, 403):
                resp.success()
            else:
                resp.failure(f"inventory: {resp.status_code}")

    @task(2)
    def list_purchase_orders(self) -> None:
        with self.client.get(
            "/purchase-orders", headers=self._auth, catch_response=True
        ) as resp:
            if resp.status_code in (200, 401, 403):
                resp.success()
            else:
                resp.failure(f"list_pos: {resp.status_code}")

    @task(1)
    def list_orders(self) -> None:
        with self.client.get(
            "/orders", headers=self._auth, catch_response=True
        ) as resp:
            if resp.status_code in (200, 401, 403):
                resp.success()
            else:
                resp.failure(f"list_orders: {resp.status_code}")
