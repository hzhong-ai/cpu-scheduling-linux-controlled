#include "queue_scheduler.h"
#include <queue>
#include <algorithm>

QueueScheduler::QueueScheduler(int last_inst, const std::vector<Process>& procs, int q)
    : Scheduler(last_inst, procs), quantum(q) {}

std::string QueueScheduler::get_name() const {
    return "RR-" + std::to_string(quantum);
}

void QueueScheduler::execute() {
    std::queue<std::pair<int, int>> ready_queue;
    int j = 0;
    int n = processes.size();

    if (processes[j].arrival_time == 0) {
        ready_queue.push(std::make_pair(j, processes[j].service_time));
        j++;
    }

    int current_quantum = quantum;
    for (int time = 0; time < last_instant; time++) {
        if (!ready_queue.empty()) {
            int process_index = ready_queue.front().first;
            ready_queue.front().second = ready_queue.front().second - 1;
            int remaining = ready_queue.front().second;
            int arr = processes[process_index].arrival_time;
            int serv = processes[process_index].service_time;
            current_quantum--;
            timeline[time][process_index] = '*';

            while (j < n && processes[j].arrival_time == time + 1) {
                ready_queue.push(std::make_pair(j, processes[j].service_time));
                j++;
            }

            if (current_quantum == 0 && remaining == 0) {
                processes[process_index].finish_time = time + 1;
                processes[process_index].turnaround_time = processes[process_index].finish_time - arr;
                processes[process_index].norm_turn = (processes[process_index].turnaround_time * 1.0f) / serv;
                current_quantum = quantum;
                ready_queue.pop();
            } else if (current_quantum == 0 && remaining != 0) {
                ready_queue.pop();
                ready_queue.push(std::make_pair(process_index, remaining));
                current_quantum = quantum;
            } else if (current_quantum != 0 && remaining == 0) {
                processes[process_index].finish_time = time + 1;
                processes[process_index].turnaround_time = processes[process_index].finish_time - arr;
                processes[process_index].norm_turn = (processes[process_index].turnaround_time * 1.0f) / serv;
                ready_queue.pop();
                current_quantum = quantum;
            }
        }
        while (j < n && processes[j].arrival_time == time + 1) {
            ready_queue.push(std::make_pair(j, processes[j].service_time));
            j++;
        }
    }
    fill_in_wait_time();
}
