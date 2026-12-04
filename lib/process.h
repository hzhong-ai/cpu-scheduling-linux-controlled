#ifndef PROCESS_H
#define PROCESS_H

#include <string>

struct Process{
	std::string name;
	int arrival_time = 0;
	int service_time = 0;
	int finish_time = 0;
	int turnaround_time = 0;
	int waiting_time = 0;
	int pid = -1;
	int priority = 0;
};

#endif
