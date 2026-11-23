#include "lottery.h"
#include <cstdlib>
#include <vector>

LotteryScheduler::LotteryScheduler(int last_inst, const std::vector<Process>& procs, int q, unsigned int seed)
    : Scheduler(last_inst, procs), quantum(q), random_seed(seed) {}

std::string LotteryScheduler::get_name() const {
    return "Lottery-" + std::to_string(quantum);
}

void LotteryScheduler::execute() {
    srand(random_seed);
    std::vector<int> remaining(processes.size());
    for (size_t i = 0; i < processes.size(); i++) {
        remaining[i] = processes[i].service_time;
    }

    int completed = 0;
    int n = processes.size();

    for (int time = 0; time < last_instant && completed < n; ) {
        int total_tickets = 0;
        std::vector<int> ready_indices;
        for (int i = 0; i < n; i++) {
            if (processes[i].arrival_time <= time && remaining[i] > 0) {
                ready_indices.push_back(i);
                int tix = processes[i].tickets > 0 ? processes[i].tickets : 100;
                total_tickets += tix;
            }
        }

        if (total_tickets == 0) {
            time++;
            continue;
        }

        int winning_ticket = rand() % total_tickets;
        int counter = 0;
        int winner = ready_indices[0];

        for (int idx : ready_indices) {
            int tix = processes[idx].tickets > 0 ? processes[idx].tickets : 100;
            counter += tix;
            if (counter > winning_ticket) {
                winner = idx;
                break;
            }
        }

        int run_duration = std::min(quantum, remaining[winner]);
        for (int t = 0; t < run_duration && (time + t) < last_instant; t++) {
            timeline[time + t][winner] = '*';
        }

        remaining[winner] -= run_duration;
        time += run_duration;

        if (remaining[winner] == 0) {
            processes[winner].finish_time = time;
            processes[winner].turnaround_time = processes[winner].finish_time - processes[winner].arrival_time;
            processes[winner].norm_turn = (processes[winner].turnaround_time * 1.0f) / processes[winner].service_time;
            completed++;
        }
    }
    fill_in_wait_time();
}
